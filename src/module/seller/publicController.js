import { getDB } from "../../config/db.js";
import { idFilter } from "../../utils/idFilter.js";

// GET /sellers/:id  (public seller profile, never private account fields)
export async function getPublicSellerProfile(req, res, next) {
  try {
    const user = await getDB()
      .collection("user")
      .findOne(
        { ...idFilter(req.params.id), role: "seller" },
        {
          projection: {
            name: 1,
            image: 1,
            bio: 1,
            createdAt: 1,
            "sellerApplication.storeName": 1,
            "sellerApplication.storeDescription": 1,
            "sellerApplication.productTypes": 1,
            "sellerApplication.portfolioUrl": 1,
          },
        }
      );

    if (!user) return res.status(404).json({ message: "Seller not found" });

    const application = user.sellerApplication ?? {};
    res.json({
      data: {
        id: user._id.toString(),
        name: application.storeName || user.name,
        storeName: application.storeName || user.name,
        storeDescription: application.storeDescription ?? "",
        productTypes: application.productTypes ?? [],
        portfolioUrl: application.portfolioUrl ?? null,
        image: user.image ?? null,
        bio: user.bio ?? "",
        memberSince: user.createdAt ?? null,
      },
    });
  } catch (error) {
    next(error);
  }
}
