import { ObjectId } from "mongodb";

// Returns an ObjectId for a valid 24-char hex string, otherwise null
export function toObjectId(id) {
  if (typeof id !== "string" || !ObjectId.isValid(id)) return null;
  const objectId = new ObjectId(id);
  return objectId.toString() === id.toLowerCase() ? objectId : null;
}
