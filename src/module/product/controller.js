import { getDB } from "../../config/db.js";
import { idFilter } from "../../utils/idFilter.js";
import { toObjectId } from "../../utils/objectId.js";
import { getPagination, pageResult } from "../../utils/pagination.js";
import { escapeRegex } from "../../utils/text.js";
import { FILE_TYPES } from "./constants.js";
import { products, findApprovedProduct, productSlug } from "./model.js";
import { reviews, toReview } from "../review/model.js";

async function getPublicCategory(categoryId) {
  if (!categoryId) return null;
  const category = await getDB()
    .collection("categories")
    .findOne({ _id: categoryId }, { projection: { name: 1, slug: 1 } });
  return category
    ? {
        id: category._id.toString(),
        name: category.name,
        slug: category.slug ?? null,
      }
    : null;
}

// Only the public side of a seller: never email, phone, status or application details
async function getPublicSeller(sellerId, fallbackName) {
  const user = await getDB()
    .collection("user")
    .findOne(idFilter(sellerId), {
      projection: { name: 1, image: 1, "sellerApplication.storeName": 1 },
    });

  const name = user?.sellerApplication?.storeName || user?.name || fallbackName || null;
  return {
    id: sellerId,
    name,
    profileUrl: `/sellers/${sellerId}`,
    ...(user?.image ? { image: user.image } : {}),
  };
}

let sellerListIndexReady;

// Create the seller listing index once per server instance if it is missing
function ensureSellerListIndex() {
  if (sellerListIndexReady) return;

  const collection = getDB().collection("products");
  const key = { sellerId: 1, status: 1, createdAt: -1 };

  sellerListIndexReady = (async () => {
    const existing = await collection
      .listIndexes()
      .toArray()
      .catch(() => []);
    const exists = existing.some(
      (index) => JSON.stringify(index.key) === JSON.stringify(key)
    );
    if (!exists) {
      await collection.createIndex(key, { name: "seller_status_createdAt" });
    }
  })().catch((error) => {
    sellerListIndexReady = undefined;
    console.error("Product seller index error:", error.message);
  });
}

// Shared explore filters: keyword search, category, seller, price range, rating and file type
async function buildExploreFilter(query) {
  const filter = { status: "approved" };

  if (typeof query.search === "string" && query.search.trim()) {
    const regex = new RegExp(escapeRegex(query.search.trim().slice(0, 100)), "i");
    filter.$or = [
      { name: regex },
      { shortDescription: regex },
      { fullDescription: regex },
      { tags: regex },
    ];
  }

  if (typeof query.category === "string" && query.category.trim()) {
    const value = query.category.trim();
    const categoryId = toObjectId(value);
    if (categoryId) {
      filter.category = categoryId;
    } else {
      const category = await getDB()
        .collection("categories")
        .findOne({ slug: value.toLowerCase() }, { projection: { _id: 1 } });
      if (!category) return { items: [] };
      filter.category = category._id;
    }
  }

  if (query.seller !== undefined && query.seller !== "") {
    const seller = typeof query.seller === "string" ? query.seller.trim() : "";
    const sellerId = toObjectId(seller);
    if (!sellerId) return { error: "Invalid seller id" };
    // Products store sellerId as a string
    filter.sellerId = sellerId.toString();
  }

  if (typeof query.fileType === "string" && query.fileType.trim()) {
    const fileType = query.fileType.trim().toLowerCase();
    if (!FILE_TYPES.includes(fileType)) return { error: "Invalid file type" };
    filter.fileType = fileType;
  }

  if (query.rating !== undefined && query.rating !== "") {
    const rating = Number(query.rating);
    if (!Number.isFinite(rating) || rating < 0 || rating > 5) {
      return { error: "Rating must be between 0 and 5" };
    }
    filter.ratingAverage = { $gte: rating };
  }

  const minPrice =
    query.minPrice !== undefined && query.minPrice !== "" ? Number(query.minPrice) : null;
  const maxPrice =
    query.maxPrice !== undefined && query.maxPrice !== "" ? Number(query.maxPrice) : null;
  if (minPrice !== null && (!Number.isFinite(minPrice) || minPrice < 0)) {
    return { error: "minPrice must be a non-negative number" };
  }
  if (maxPrice !== null && (!Number.isFinite(maxPrice) || maxPrice < 0)) {
    return { error: "maxPrice must be a non-negative number" };
  }
  if (minPrice !== null && maxPrice !== null && minPrice > maxPrice) {
    return { error: "minPrice cannot be greater than maxPrice" };
  }

  if (minPrice !== null || maxPrice !== null) {
    const effectivePrice = { $ifNull: ["$discountPrice", "$price"] };
    const bounds = [];
    if (minPrice !== null) bounds.push({ $gte: [effectivePrice, minPrice] });
    if (maxPrice !== null) bounds.push({ $lte: [effectivePrice, maxPrice] });
    filter.$expr = bounds.length === 1 ? bounds[0] : { $and: bounds };
  }

  return { filter };
}

const SORT_OPTIONS = {
  price_asc: { effectivePrice: 1, _id: 1 },
  price_desc: { effectivePrice: -1, _id: 1 },
  newest: { createdAt: -1, _id: -1 },
  popular: { totalSales: -1, ratingAverage: -1, _id: 1 },
};

// GET /products?search=&category=&seller=&minPrice=&maxPrice=&rating=&fileType=&sort=&page=&limit=
export async function listProducts(req, res, next) {
  try {
    ensureSellerListIndex();
    const built = await buildExploreFilter(req.query);
    if (built.error) return res.status(400).json({ message: built.error });

    const pagination = getPagination(req.query);
    if (built.items) {
      return res.json(pageResult([], 0, pagination));
    }

    const sort = SORT_OPTIONS[req.query.sort] ? req.query.sort : "newest";
    const pipeline = [{ $match: built.filter }];

    // Only price sorting needs the computed discounted price
    if (sort === "price_asc" || sort === "price_desc") {
      pipeline.push({
        $addFields: { effectivePrice: { $ifNull: ["$discountPrice", "$price"] } },
      });
    }

    pipeline.push(
      { $sort: SORT_OPTIONS[sort] },
      {
        $facet: {
          items: [
            { $skip: pagination.skip },
            { $limit: pagination.limit },
            {
              $lookup: {
                from: "categories",
                localField: "category",
                foreignField: "_id",
                as: "_category",
              },
            },
            {
              $project: {
                _id: 1,
                name: 1,
                slug: 1,
                thumbnail: 1,
                category: 1,
                price: 1,
                discountPrice: 1,
                sellerId: 1,
                sellerName: 1,
                ratingAverage: 1,
                ratingCount: 1,
                totalSales: 1,
                categoryName: {
                  $ifNull: [{ $arrayElemAt: ["$_category.name", 0] }, "Unknown"],
                },
                categorySlug: {
                  $ifNull: [{ $arrayElemAt: ["$_category.slug", 0] }, null],
                },
              },
            },
          ],
          total: [{ $count: "count" }],
        },
      }
    );

    const [result = { items: [], total: [] }] = await products()
      .aggregate(pipeline)
      .toArray();

    const total = result.total[0]?.count ?? 0;
    const data = result.items.map((item) => ({
      id: item._id.toString(),
      name: item.name,
      slug: item.slug || productSlug(item.name, item._id),
      thumbnail: item.thumbnail,
      category: item.category ? item.category.toString() : null,
      categoryName: item.categoryName,
      categorySlug: item.categorySlug,
      price: item.price,
      discountPrice: item.discountPrice ?? null,
      sellerId: item.sellerId,
      sellerName: item.sellerName,
      ratingAverage: item.ratingAverage ?? 0,
      ratingCount: item.ratingCount ?? 0,
      totalSales: item.totalSales ?? 0,
    }));

    res.json(pageResult(data, total, pagination));
  } catch (error) {
    next(error);
  }
}

// GET /products/:idOrSlug  (public, approved products only)
export async function getProductDetail(req, res, next) {
  try {
    const product = await findApprovedProduct(req.params.idOrSlug);
    if (!product) {
      return res.status(404).json({ message: "Product not found" });
    }

    const [category, seller, reviewDocs] = await Promise.all([
      getPublicCategory(product.category),
      getPublicSeller(product.sellerId, product.sellerName),
      reviews()
        .find({ productId: product._id, verifiedPurchase: { $ne: false } })
        .sort({ createdAt: -1 })
        .limit(5)
        .toArray(),
    ]);

    res.json({
      data: {
        id: product._id.toString(),
        name: product.name,
        slug: product.slug || productSlug(product.name, product._id),
        category: product.category ? product.category.toString() : null,
        categoryName: category?.name ?? "Unknown",
        categorySlug: category?.slug ?? null,
        shortDescription: product.shortDescription,
        fullDescription: product.fullDescription,
        thumbnail: product.thumbnail,
        previewImages: product.previewImages ?? [],
        price: product.price,
        discountPrice: product.discountPrice ?? null,
        sellerId: product.sellerId,
        sellerName: seller.name || product.sellerName,
        seller,
        ratingAverage: product.ratingAverage ?? 0,
        ratingCount: product.ratingCount ?? 0,
        reviews: reviewDocs.map(toReview),
        fileType: product.fileType,
        fileSize: product.fileSize,
        tags: product.tags ?? [],
        totalSales: product.totalSales ?? 0,
        hasFile: Boolean(product.fileKey),
        createdAt: product.createdAt,
        updatedAt: product.updatedAt,
      },
    });
  } catch (error) {
    next(error);
  }
}
