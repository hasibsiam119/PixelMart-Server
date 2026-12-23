export const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50 MB (Supabase free plan limit)

export const FILE_TYPES = [
  "zip", "rar", "7z", "pdf", "epub", "psd", "ai", "fig", "sketch", "pptx", "xd",
];

export const PRODUCT_STATUSES = ["pending", "approved", "rejected", "archived"];

// Changing any of these sends an approved product back for re-approval
export const REVIEW_FIELDS = [
  "name", "category", "shortDescription", "fullDescription",
  "thumbnail", "previewImages", "fileKey", "fileType", "fileSize",
];
