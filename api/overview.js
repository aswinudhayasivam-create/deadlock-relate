const { state } = require("./_shared");
module.exports = (req, res) => {
  res.setHeader("cache-control", "no-store");
  res.status(200).json(state().overview);
};
