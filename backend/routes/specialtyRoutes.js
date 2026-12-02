const express = require("express");
const verifyJWT = require("../middleware/verifyJWT");
const requireAdmin = require("../middleware/requireAdmin");
const validateObjectId = require("../middleware/validateObjectId");
const asyncHandler = require("../middleware/asyncHandler");
const controller = require("../controller/specialtyController");

const router = express.Router();
router.get("/", asyncHandler(controller.list));
router.post("/", verifyJWT, requireAdmin, asyncHandler(controller.create));
router.patch("/config/mode", verifyJWT, requireAdmin, asyncHandler(controller.updateMode));
router.patch("/:id", verifyJWT, requireAdmin, validateObjectId, asyncHandler(controller.update));
router.delete("/:id", verifyJWT, requireAdmin, validateObjectId, asyncHandler(controller.remove));

module.exports = router;
