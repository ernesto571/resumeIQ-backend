import express from "express";
import { uploadResume } from "../config/cloudinary.config.js";
import { requireLogin } from "../middleware/auth.middleware.js";
import { deleteResume, getResumeById, getUserResumes, uploadResumeController } from "../controllers/resume.controller.js";

const router = express.Router();

router.use(requireLogin); // all resume routes are protected
router.post("/upload", (req, res, next) => {
    uploadResume.single("resume")(req, res, (err) => {
        if (err) {
            console.error("🔴 Multer error:", {
                message: err.message,
                stack: err.stack,
                code: err.code,
            });
            return res.status(400).json({ message: err.message });
        }
        next();
    });
}, uploadResumeController);
router.get("/", getUserResumes);
router.get("/:id", getResumeById);
router.delete("/:id", deleteResume);

export default router;