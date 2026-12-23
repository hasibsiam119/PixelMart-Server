import { ObjectId } from "mongodb";

// Better Auth's MongoDB adapter generally stores _id as an ObjectId.
// This helper supports both ObjectId and string ID formats.
export function idFilter(id) {
  if (ObjectId.isValid(id)) {
    return { _id: { $in: [new ObjectId(id), String(id)] } };
  }
  return { _id: String(id) };
}
