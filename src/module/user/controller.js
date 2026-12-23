import { getDB } from "../../config/db.js";
import { idFilter } from "../../utils/idFilter.js";

const PROJECTION = {
  name: 1, email: 1, image: 1, phone: 1, bio: 1,
  role: 1, status: 1, createdAt: 1,
};

async function findProfile(id) {
  const user = await getDB().collection("user").findOne(idFilter(id), { projection: PROJECTION });
  if (!user) return null;
  const { _id, ...rest } = user;
  return { id: _id.toString(), ...rest };
}

export async function getMe(req, res, next) {
  try {
    const profile = await findProfile(req.user.id);
    if (!profile) return res.status(404).json({ message: "User not found" });
    res.json({ data: profile });
  } catch (error) {
    next(error);
  }
}

// Only whitelisted fields can be updated. Never allow role, status, or email to be changed.
export async function updateMe(req, res, next) {
  try {
    const { name, image, phone, bio } = req.body ?? {};
    const updates = {};

    if (name !== undefined) {
      if (typeof name !== "string" || name.trim().length < 2 || name.length > 80) {
        return res.status(400).json({ message: "Name must be 2-80 characters" });
      }
      updates.name = name.trim();
    }
    if (image !== undefined) {
      if (typeof image !== "string" || image.length > 500) {
        return res.status(400).json({ message: "Invalid image URL" });
      }
      updates.image = image.trim();
    }
    if (phone !== undefined) {
      if (typeof phone !== "string" || phone.length > 20) {
        return res.status(400).json({ message: "Invalid phone number" });
      }
      updates.phone = phone.trim();
    }
    if (bio !== undefined) {
      if (typeof bio !== "string" || bio.length > 500) {
        return res.status(400).json({ message: "Bio must be at most 500 characters" });
      }
      updates.bio = bio.trim();
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ message: "No valid fields to update" });
    }

    updates.updatedAt = new Date();
    await getDB().collection("user").updateOne(idFilter(req.user.id), { $set: updates });

    const profile = await findProfile(req.user.id);
    res.json({ message: "Profile updated", data: profile });
  } catch (error) {
    next(error);
  }
}
