import express from "express";
import { requireLogin } from "../middleware/auth.middleware.js";
import { analyzeResume, getAnalysesByResume, getLatestAnalysis, getUserAnalysis } from "../controllers/analyses.controller.js";

const router = express.Router();

router.use(requireLogin);

router.post("/", analyzeResume);                              
router.get("/all", getUserAnalysis);  
router.get("/latest/:resume_id", getLatestAnalysis);           
router.get("/:resume_id", getAnalysesByResume);                

export default router; 