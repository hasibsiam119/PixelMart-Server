import { getDB } from "../../config/db.js";
import { idFilter } from "../../utils/idFilter.js";
import { findApprovedProduct, productSlug } from "./model.js";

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

// GET /products/:idOrSlug  (public, approved products only)
export async function getProductDetail(req, res, next) {
  try {
    const product = await findApprovedProduct(req.params.idOrSlug);
    if (!product) {
      return res.status(404).json({ message: "Product not found" });
    }

    const [category, seller] = await Promise.all([
      getPublicCategory(product.category),
      getPublicSeller(product.sellerId, product.sellerName),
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
