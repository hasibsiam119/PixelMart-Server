import { getDB } from "../../config/db.js";
import { idFilter } from "../../utils/idFilter.js";
import { escapeRegex } from "../../utils/text.js";
import { getPagination, pageResult } from "../../utils/pagination.js";

const ALLOWED_ROLES = ["buyer", "seller", "admin"];
const LIST_PROJECTION = {
  name: 1,
  email: 1,
  image: 1,
  role: 1,
  status: 1,
  createdAt: 1,
  updatedAt: 1,
};
const DETAIL_PROJECTION = { ...LIST_PROJECTION, phone: 1, bio: 1 };

const users = () => getDB().collection("user");

function toAdminUser(doc, { detail = false } = {}) {
  const user = {
    id: doc._id.toString(),
    name: doc.name ?? "",
    email: doc.email ?? "",
    image: doc.image ?? null,
    role: doc.role ?? "buyer",
    status: doc.status === "blocked" ? "blocked" : "active",
    createdAt: doc.createdAt ?? null,
    updatedAt: doc.updatedAt ?? null,
  };
  if (detail) {
    user.phone = doc.phone ?? "";
    user.bio = doc.bio ?? "";
  }
  return user;
}

async function hasAnotherActiveAdmin(excludeId) {
  const count = await users().countDocuments({
    _id: { $ne: excludeId },
    role: "admin",
    status: { $ne: "blocked" },
  });
  return count > 0;
}

// GET /admin/users?search=&role=&status=&page=&limit=
export async function listAdminUsers(req, res, next) {
  try {
    const pagination = getPagination(req.query);
    const { search, role, status } = req.query;
    const filter = {};

    if (search !== undefined && search !== "") {
      if (typeof search !== "string") {
        return res.status(400).json({ message: "Search must be text" });
      }
      if (search.trim()) {
        const regex = new RegExp(escapeRegex(search.trim().slice(0, 80)), "i");
        filter.$or = [{ name: regex }, { email: regex }];
      }
    }

    if (role !== undefined && role !== "") {
      if (!ALLOWED_ROLES.includes(role)) {
        return res.status(400).json({ message: "Role must be buyer, seller or admin" });
      }
      filter.role = role === "buyer" ? { $in: ["buyer", null] } : role;
    }

    if (status !== undefined && status !== "") {
      if (!["active", "blocked"].includes(status)) {
        return res.status(400).json({ message: "Status must be active or blocked" });
      }
      filter.status = status === "blocked" ? "blocked" : { $ne: "blocked" };
    }

    const [items, total] = await Promise.all([
      users()
        .find(filter, { projection: LIST_PROJECTION })
        .sort({ createdAt: -1, _id: -1 })
        .skip(pagination.skip)
        .limit(pagination.limit)
        .toArray(),
      users().countDocuments(filter),
    ]);

    res.json(pageResult(items.map((user) => toAdminUser(user)), total, pagination));
  } catch (error) {
    next(error);
  }
}

// GET /admin/users/:id
export async function getAdminUser(req, res, next) {
  try {
    const user = await users().findOne(idFilter(req.params.id), {
      projection: DETAIL_PROJECTION,
    });
    if (!user) return res.status(404).json({ message: "User not found" });

    res.json({ data: toAdminUser(user, { detail: true }) });
  } catch (error) {
    next(error);
  }
}

// PATCH /admin/users/:id/role   body: { role }
export async function updateUserRole(req, res, next) {
  try {
    const role = typeof req.body?.role === "string" ? req.body.role.trim().toLowerCase() : "";
    if (!ALLOWED_ROLES.includes(role)) {
      return res.status(400).json({ message: "Role must be buyer, seller or admin" });
    }

    const user = await users().findOne(idFilter(req.params.id), {
      projection: LIST_PROJECTION,
    });
    if (!user) return res.status(404).json({ message: "User not found" });

    if (user.role === role) {
      return res.json({ message: "User role unchanged", data: toAdminUser(user) });
    }

    // Never leave the platform without an active admin
    if (user.role === "admin" && user.status !== "blocked" && role !== "admin") {
      if (!(await hasAnotherActiveAdmin(user._id))) {
        return res.status(409).json({
          message: "Cannot demote the only active admin account",
          code: "LAST_ADMIN",
        });
      }
    }

    const updatedAt = new Date();
    await users().updateOne({ _id: user._id }, { $set: { role, updatedAt } });

    res.json({
      message: "User role updated",
      data: toAdminUser({ ...user, role, updatedAt }),
    });
  } catch (error) {
    next(error);
  }
}

// PATCH /admin/users/:id/block
export async function blockUser(req, res, next) {
  try {
    const user = await users().findOne(idFilter(req.params.id), {
      projection: LIST_PROJECTION,
    });
    if (!user) return res.status(404).json({ message: "User not found" });

    if (user.status === "blocked") {
      return res.json({ message: "User is already blocked", data: toAdminUser(user) });
    }

    if (user.role === "admin" && !(await hasAnotherActiveAdmin(user._id))) {
      return res.status(409).json({
        message: "Cannot block the only active admin account",
        code: "LAST_ADMIN",
      });
    }

    const updatedAt = new Date();
    await users().updateOne(
      { _id: user._id },
      { $set: { status: "blocked", updatedAt } }
    );

    res.json({
      message: "User blocked",
      data: toAdminUser({ ...user, status: "blocked", updatedAt }),
    });
  } catch (error) {
    next(error);
  }
}

// PATCH /admin/users/:id/unblock
export async function unblockUser(req, res, next) {
  try {
    const user = await users().findOne(idFilter(req.params.id), {
      projection: LIST_PROJECTION,
    });
    if (!user) return res.status(404).json({ message: "User not found" });

    if (user.status !== "blocked") {
      return res.json({ message: "User is already active", data: toAdminUser(user) });
    }

    const updatedAt = new Date();
    await users().updateOne(
      { _id: user._id },
      { $set: { status: "active", updatedAt } }
    );

    res.json({
      message: "User unblocked",
      data: toAdminUser({ ...user, status: "active", updatedAt }),
    });
  } catch (error) {
    next(error);
  }
}
