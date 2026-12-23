import { getDB } from "../../config/db.js";
import { idFilter } from "../../utils/idFilter.js";

const users = () => getDB().collection("user");

const APPLICANT_PROJECTION = {
  name: 1,
  email: 1,
  image: 1,
  role: 1,
  status: 1,
  sellerApplication: 1,
};

// Turn a user document into a safe API object (_id -> id)
function toApplicant(user) {
  const { _id, ...rest } = user;
  return { id: _id.toString(), ...rest };
}

// Escape user input before using it inside a RegExp
function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function validateApplication(body) {
  const storeName = typeof body.storeName === "string" ? body.storeName.trim() : "";
  const storeDescription =
    typeof body.storeDescription === "string" ? body.storeDescription.trim() : "";
  const phone = typeof body.phone === "string" ? body.phone.trim() : "";
  const portfolioUrl =
    typeof body.portfolioUrl === "string" ? body.portfolioUrl.trim() : "";

  if (storeName.length < 3 || storeName.length > 60) {
    return { error: "Store name must be 3-60 characters" };
  }
  if (storeDescription.length < 20 || storeDescription.length > 1000) {
    return { error: "Store description must be 20-1000 characters" };
  }
  if (!/^[0-9+\-\s()]{6,20}$/.test(phone)) {
    return { error: "Please enter a valid phone number" };
  }

  if (!Array.isArray(body.productTypes) || body.productTypes.length === 0) {
    return { error: "Select at least one product type" };
  }
  const productTypes = [
    ...new Set(
      body.productTypes
        .filter((item) => typeof item === "string")
        .map((item) => item.trim())
        .filter(Boolean)
    ),
  ];
  if (
    productTypes.length === 0 ||
    productTypes.length > 8 ||
    productTypes.some((item) => item.length > 40)
  ) {
    return { error: "Provide 1-8 product types (max 40 characters each)" };
  }

  if (portfolioUrl) {
    let parsed;
    try {
      parsed = new URL(portfolioUrl);
    } catch {
      return { error: "Portfolio URL is not valid" };
    }
    if (!["http:", "https:"].includes(parsed.protocol) || portfolioUrl.length > 300) {
      return { error: "Portfolio URL must be a valid http(s) link" };
    }
  }

  return {
    value: { storeName, storeDescription, phone, productTypes, portfolioUrl },
  };
}

/* ---------- Buyer ---------- */

// POST /seller-applications
export async function submitApplication(req, res, next) {
  try {
    const { error, value } = validateApplication(req.body ?? {});
    if (error) return res.status(400).json({ message: error });

    const application = {
      ...value,
      status: "pending",
      rejectionReason: null,
      submittedAt: new Date(),
      reviewedAt: null,
      reviewedBy: null,
    };

    // Conditional update: only a buyer without a pending/approved application can apply.
    // $nin also matches users who have no application yet.
    const result = await users().updateOne(
      {
        ...idFilter(req.user.id),
        role: "buyer",
        "sellerApplication.status": { $nin: ["pending", "approved"] },
      },
      { $set: { sellerApplication: application, updatedAt: new Date() } }
    );

    if (result.matchedCount === 0) {
      return res.status(409).json({
        message: "You already have a pending or approved seller application",
        code: "APPLICATION_EXISTS",
      });
    }

    res.status(201).json({ message: "Application submitted", data: application });
  } catch (error) {
    next(error);
  }
}

// GET /seller-applications/me
export async function getMyApplication(req, res, next) {
  try {
    const user = await users().findOne(idFilter(req.user.id), {
      projection: { sellerApplication: 1 },
    });

    if (!user?.sellerApplication) {
      return res.json({ data: { status: "none" } });
    }

    res.json({ data: user.sellerApplication });
  } catch (error) {
    next(error);
  }
}

/* ---------- Admin ---------- */

// GET /admin/seller-applications?status=&search=&page=&limit=
export async function listApplications(req, res, next) {
  try {
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 10, 1), 50);
    const { status, search } = req.query;

    const filter = { sellerApplication: { $exists: true } };

    if (["pending", "approved", "rejected"].includes(status)) {
      filter["sellerApplication.status"] = status;
    }

    if (typeof search === "string" && search.trim()) {
      const regex = new RegExp(escapeRegex(search.trim().slice(0, 60)), "i");
      filter.$or = [
        { name: regex },
        { email: regex },
        { "sellerApplication.storeName": regex },
      ];
    }

    const [items, total] = await Promise.all([
      users()
        .find(filter, { projection: APPLICANT_PROJECTION })
        .sort({ "sellerApplication.submittedAt": -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .toArray(),
      users().countDocuments(filter),
    ]);

    res.json({
      data: items.map(toApplicant),
      total,
      page,
      totalPages: Math.max(Math.ceil(total / limit), 1),
      limit,
    });
  } catch (error) {
    next(error);
  }
}

// GET /admin/seller-applications/:userId
export async function getApplication(req, res, next) {
  try {
    const user = await users().findOne(
      { ...idFilter(req.params.userId), sellerApplication: { $exists: true } },
      { projection: APPLICANT_PROJECTION }
    );

    if (!user) return res.status(404).json({ message: "Application not found" });
    res.json({ data: toApplicant(user) });
  } catch (error) {
    next(error);
  }
}

// PATCH /admin/seller-applications/:userId/approve
export async function approveApplication(req, res, next) {
  try {
    // Only a pending application of a current buyer can be approved.
    // Approval promotes the user to seller in the same atomic update.
    const result = await users().findOneAndUpdate(
      {
        ...idFilter(req.params.userId),
        role: "buyer",
        "sellerApplication.status": "pending",
      },
      {
        $set: {
          role: "seller",
          "sellerApplication.status": "approved",
          "sellerApplication.rejectionReason": null,
          "sellerApplication.reviewedAt": new Date(),
          "sellerApplication.reviewedBy": req.user.id,
          updatedAt: new Date(),
        },
      },
      { returnDocument: "after", projection: APPLICANT_PROJECTION }
    );

    // mongodb driver v5 returns { value }, v6 returns the document itself
    const updated = result?.value ?? result;

    if (!updated || !updated._id) {
      return res.status(409).json({
        message: "Application not found or already reviewed",
        code: "NOT_PENDING",
      });
    }

    res.json({ message: "Application approved", data: toApplicant(updated) });
  } catch (error) {
    next(error);
  }
}

// PATCH /admin/seller-applications/:userId/reject   body: { reason }
export async function rejectApplication(req, res, next) {
  try {
    const reason =
      typeof req.body?.reason === "string" ? req.body.reason.trim() : "";

    if (reason.length < 5 || reason.length > 300) {
      return res
        .status(400)
        .json({ message: "Rejection reason must be 5-300 characters" });
    }

    const result = await users().findOneAndUpdate(
      {
        ...idFilter(req.params.userId),
        "sellerApplication.status": "pending",
      },
      {
        $set: {
          "sellerApplication.status": "rejected",
          "sellerApplication.rejectionReason": reason,
          "sellerApplication.reviewedAt": new Date(),
          "sellerApplication.reviewedBy": req.user.id,
          updatedAt: new Date(),
        },
      },
      { returnDocument: "after", projection: APPLICANT_PROJECTION }
    );

    const updated = result?.value ?? result;

    if (!updated || !updated._id) {
      return res.status(409).json({
        message: "Application not found or already reviewed",
        code: "NOT_PENDING",
      });
    }

    res.json({ message: "Application rejected", data: toApplicant(updated) });
  } catch (error) {
    next(error);
  }
}