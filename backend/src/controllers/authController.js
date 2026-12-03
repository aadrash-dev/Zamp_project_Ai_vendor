import User from '../models/User.js';
import {
  clearAuthCookie,
  setAuthCookie,
  signAuthToken,
} from '../middleware/authMiddleware.js';
import { AppError } from '../middleware/errorMiddleware.js';
import {
  validateLoginInput,
  validateRegisterInput,
} from '../validators/requestValidators.js';

export async function register(req, res, next) {
  try {
    const data = validateRegisterInput(req.body);

    const existing = await User.findOne({ email: data.email });
    if (existing) {
      throw new AppError('An account with this email already exists.', 409);
    }

    const passwordHash = await User.hashPassword(data.password);
    const user = await User.create({
      name: data.name,
      email: data.email,
      passwordHash,
      role: data.role,
    });

    const token = signAuthToken(user);
    setAuthCookie(res, token);

    res.status(201).json({
      user: user.toJSON(),
      message: 'Registration successful',
    });
  } catch (err) {
    next(err);
  }
}

export async function login(req, res, next) {
  try {
    const data = validateLoginInput(req.body);

    const user = await User.findOne({ email: data.email }).select('+passwordHash');
    if (!user) {
      throw new AppError('Invalid email or password.', 401);
    }

    const matches = await user.comparePassword(data.password);
    if (!matches) {
      throw new AppError('Invalid email or password.', 401);
    }

    const token = signAuthToken(user);
    setAuthCookie(res, token);

    res.json({
      user: user.toJSON(),
      message: 'Login successful',
    });
  } catch (err) {
    next(err);
  }
}

export function logout(_req, res) {
  clearAuthCookie(res);
  res.json({ message: 'Logged out successfully' });
}

export function getMe(req, res) {
  res.json({ user: req.user.toJSON() });
}
