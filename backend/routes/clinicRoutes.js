const express = require("express");
const asyncHandler = require("../middleware/asyncHandler");
const controller = require("../controller/clinicController");

const router = express.Router();
router.get("/public", asyncHandler(controller.getPublic));

module.exports = router;
