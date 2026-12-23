function cleanText(value) {
  return typeof value === "string" ? value.trim() : "";
}

// partial = true is used for updates (only validate the fields that were sent)
export function validateReview(body, { partial = false } = {}) {
  const value = {};
  const provided = (key) => body[key] !== undefined;

  if (!partial || provided("rating")) {
    const rating = Number(body.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return { error: "Rating must be an integer between 1 and 5" };
    }
    value.rating = rating;
  }

  if (!partial || provided("comment")) {
    const comment = cleanText(body.comment);
    if (comment.length < 3 || comment.length > 1000) {
      return { error: "Review text must be 3-1000 characters" };
    }
    value.comment = comment;
  }

  if (partial && Object.keys(value).length === 0) {
    return { error: "Send a rating or review text to update" };
  }

  return { value };
}
