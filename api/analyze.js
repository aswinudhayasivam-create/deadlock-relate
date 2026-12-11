const { analyze } = require("./_shared");
module.exports = (req, res) => {
  const held = String(req.query.held || "").split(",").filter(Boolean);
  const want = String(req.query.want || "");
  res.setHeader("cache-control", "no-store");
  res.status(200).json(analyze(held, want));
};
