export function verifyAdmin(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ message: "Please log in first" });
  }

  if (req.user.role !== "admin") {
    return res.status(403).json({ message: "Admin access is required" });
  }

  next();
}