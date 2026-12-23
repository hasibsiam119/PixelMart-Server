import { FILE_TYPES, MAX_FILE_SIZE } from "./constants.js";
import { isHttpUrl } from "../../utils/text.js";

export function getExtension(fileName) {
  if (typeof fileName !== "string" || !fileName.includes(".")) return "";
  return fileName.split(".").pop().toLowerCase();
}

function cleanText(value) {
  return typeof value === "string" ? value.trim() : "";
}

function isMoney(value) {
  return typeof value === "number" && Number.isFinite(value) && value > 0 && value <= 10000;
}

// partial = true is used for updates (only validate the fields that were sent)
export function validateProduct(body, { partial = false, existing = null } = {}) {
  const value = {};
  const provided = (key) => body[key] !== undefined;
  const check = (key) => provided(key) || !partial;

  if (check("name")) {
    const name = cleanText(body.name);
    if (name.length < 3 || name.length > 100) {
      return { error: "Product name must be 3-100 characters" };
    }
    value.name = name;
  }

  if (check("shortDescription")) {
    const text = cleanText(body.shortDescription);
    if (text.length < 10 || text.length > 200) {
      return { error: "Short description must be 10-200 characters" };
    }
    value.shortDescription = text;
  }

  if (check("fullDescription")) {
    const text = cleanText(body.fullDescription);
    if (text.length < 30 || text.length > 5000) {
      return { error: "Full description must be 30-5000 characters" };
    }
    value.fullDescription = text;
  }

  if (check("category")) {
    if (typeof body.category !== "string" || !body.category.trim()) {
      return { error: "Category is required" };
    }
    value.category = body.category.trim(); // checked against the DB in the controller
  }

  if (check("thumbnail")) {
    if (!isHttpUrl(body.thumbnail)) {
      return { error: "Thumbnail must be a valid image link" };
    }
    value.thumbnail = body.thumbnail.trim();
  }

  if (check("previewImages")) {
    const images = body.previewImages;
    if (!Array.isArray(images) || images.length < 1 || images.length > 8) {
      return { error: "Add 1-8 preview images" };
    }
    if (!images.every((url) => isHttpUrl(url))) {
      return { error: "Every preview image must be a valid image link" };
    }
    value.previewImages = images.map((url) => url.trim());
  }

  // fileKey and fileSize always travel together
  if (provided("fileKey") !== provided("fileSize") && partial) {
    return { error: "Send fileKey and fileSize together" };
  }

  if (check("fileKey")) {
    if (typeof body.fileKey !== "string" || body.fileKey.length > 300) {
      return { error: "Product file is required" };
    }
    const extension = getExtension(body.fileKey);
    if (!FILE_TYPES.includes(extension)) {
      return { error: `Allowed file types: ${FILE_TYPES.join(", ")}` };
    }
    value.fileKey = body.fileKey;
    // File type comes from the real file extension, not from the client
    value.fileType = extension;
  }

  if (check("fileSize")) {
    const size = Number(body.fileSize);
    if (!Number.isInteger(size) || size <= 0) {
      return { error: "File size is required" };
    }
    if (size > MAX_FILE_SIZE) {
      return { error: "File must be 50 MB or smaller" };
    }
    value.fileSize = size;
  }

  if (check("price")) {
    if (!isMoney(body.price)) {
      return { error: "Price must be a number between 0.01 and 10000" };
    }
    value.price = Math.round(body.price * 100) / 100;
  }

  // Discount price is optional. null or "" removes it.
  if (provided("discountPrice")) {
    if (body.discountPrice === null || body.discountPrice === "") {
      value.discountPrice = null;
    } else if (!isMoney(body.discountPrice)) {
      return { error: "Discount price must be a valid number" };
    } else {
      value.discountPrice = Math.round(body.discountPrice * 100) / 100;
    }
  }

  if (check("tags")) {
    const tags = body.tags;
    if (!Array.isArray(tags) || tags.length < 1 || tags.length > 10) {
      return { error: "Add 1-10 tags" };
    }
    const cleaned = [
      ...new Set(
        tags
          .filter((tag) => typeof tag === "string")
          .map((tag) => tag.trim().toLowerCase())
          .filter(Boolean)
      ),
    ];
    if (cleaned.length === 0 || cleaned.some((tag) => tag.length > 30)) {
      return { error: "Tags must be 1-30 characters each" };
    }
    value.tags = cleaned;
  }

  // Discount must always be lower than the regular price
  const price = value.price ?? existing?.price;
  const discount = provided("discountPrice") ? value.discountPrice : existing?.discountPrice;
  if (discount !== null && discount !== undefined && price !== undefined && discount >= price) {
    return { error: "Discount price must be lower than the regular price" };
  }

  return { value };
}
