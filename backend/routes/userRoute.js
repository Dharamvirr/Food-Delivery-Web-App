import express from 'express';
import { 
  getAuthConfig,
  loginUser, 
  registerUser, 
  googleAuth,
  forgotPassword,
  verifyResetCode,
  resetPassword,
  getUserProfile,
  toggleFavorite, 
  getFavorites, 
  getAddresses, 
  saveAddress, 
  deleteAddress 
} from '../controllers/userController.js';
import authMiddleware from '../middleware/auth.js';

const userRouter = express.Router();

userRouter.get("/auth-config", getAuthConfig);
userRouter.post("/register", registerUser);
userRouter.post("/login", loginUser);
userRouter.post("/google", googleAuth);
userRouter.post("/forgot-password", forgotPassword);
userRouter.post("/verify-reset-code", verifyResetCode);
userRouter.post("/reset-password", resetPassword);
userRouter.get("/profile", authMiddleware, getUserProfile);

// Favorites endpoints
userRouter.post("/favorites/toggle", authMiddleware, toggleFavorite);
userRouter.get("/favorites", authMiddleware, getFavorites);

// Addresses endpoints
userRouter.get("/addresses", authMiddleware, getAddresses);
userRouter.post("/addresses/save", authMiddleware, saveAddress);
userRouter.post("/addresses/delete", authMiddleware, deleteAddress);

export default userRouter;