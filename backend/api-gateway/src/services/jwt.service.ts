import jwt from 'jsonwebtoken';
import { JWTPayload } from '@/types';
import { config } from '@/config';
import { Logger } from '@/utils/logger';
import bcrypt from 'bcrypt';
import { v4 as uuidv4 } from 'uuid';

export class JWTService {
  private static readonly JWT_SECRET = config.jwt.secret;
  private static readonly JWT_EXPIRES_IN = config.jwt.expiresIn;
  private static readonly JWT_REFRESH_EXPIRES_IN = config.jwt.refreshExpiresIn;
  private static readonly JWT_ISSUER = config.jwt.issuer;
  private static readonly JWT_AUDIENCE = config.jwt.audience;

  /**
   * Generate access token
   */
  static generateAccessToken(payload: Omit<JWTPayload, 'iss' | 'aud' | 'exp' | 'iat' | 'jti' | 'token_type'>): string {
    const jwtPayload: JWTPayload = {
      ...payload,
      iss: this.JWT_ISSUER,
      aud: this.JWT_AUDIENCE,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + this.parseExpirationTime(this.JWT_EXPIRES_IN),
      jti: uuidv4(),
      token_type: 'access',
    };

    try {
      const token = jwt.sign(jwtPayload, this.JWT_SECRET, {
        issuer: this.JWT_ISSUER,
        audience: this.JWT_AUDIENCE,
        expiresIn: this.JWT_EXPIRES_IN,
        jwtid: jwtPayload.jti,
      });

      Logger.info('Access token generated', {
        userId: payload.sub,
        jti: jwtPayload.jti,
        exp: jwtPayload.exp,
      });

      return token;
    } catch (error) {
      Logger.error('Failed to generate access token', error as Error, {
        userId: payload.sub,
      });
      throw new Error('Token generation failed');
    }
  }

  /**
   * Generate refresh token
   */
  static generateRefreshToken(userId: string, sessionId: string): string {
    const payload = {
      sub: userId,
      session_id: sessionId,
      iss: this.JWT_ISSUER,
      aud: this.JWT_AUDIENCE,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + this.parseExpirationTime(this.JWT_REFRESH_EXPIRES_IN),
      jti: uuidv4(),
      token_type: 'refresh',
    };

    try {
      const token = jwt.sign(payload, this.JWT_SECRET, {
        issuer: this.JWT_ISSUER,
        audience: this.JWT_AUDIENCE,
        expiresIn: this.JWT_REFRESH_EXPIRES_IN,
        jwtid: payload.jti,
      });

      Logger.info('Refresh token generated', {
        userId,
        sessionId,
        jti: payload.jti,
      });

      return token;
    } catch (error) {
      Logger.error('Failed to generate refresh token', error as Error, {
        userId,
        sessionId,
      });
      throw new Error('Refresh token generation failed');
    }
  }

  /**
   * Verify access token
   */
  static verifyAccessToken(token: string): JWTPayload {
    try {
      const decoded = jwt.verify(token, this.JWT_SECRET, {
        issuer: this.JWT_ISSUER,
        audience: this.JWT_AUDIENCE,
      }) as JWTPayload;

      // Ensure it's an access token
      if (decoded.token_type !== 'access') {
        throw new Error('Invalid token type');
      }

      Logger.debug('Access token verified', {
        userId: decoded.sub,
        jti: decoded.jti,
      });

      return decoded;
    } catch (error) {
      Logger.error('Token verification failed', error as Error, {
        token: token.substring(0, 20) + '...',
      });
      throw error;
    }
  }

  /**
   * Verify refresh token
   */
  static verifyRefreshToken(token: string): { sub: string; session_id: string; jti: string } {
    try {
      const decoded = jwt.verify(token, this.JWT_SECRET, {
        issuer: this.JWT_ISSUER,
        audience: this.JWT_AUDIENCE,
      }) as any;

      // Ensure it's a refresh token
      if (decoded.token_type !== 'refresh') {
        throw new Error('Invalid token type');
      }

      Logger.debug('Refresh token verified', {
        userId: decoded.sub,
        sessionId: decoded.session_id,
        jti: decoded.jti,
      });

      return {
        sub: decoded.sub,
        session_id: decoded.session_id,
        jti: decoded.jti,
      };
    } catch (error) {
      Logger.error('Refresh token verification failed', error as Error);
      throw error;
    }
  }

  /**
   * Decode token without verification (for inspection)
   */
  static decodeToken(token: string): JWTPayload | null {
    try {
      return jwt.decode(token) as JWTPayload;
    } catch (error) {
      Logger.error('Token decode failed', error as Error);
      return null;
    }
  }

  /**
   * Check if token is expired
   */
  static isTokenExpired(token: string): boolean {
    const decoded = this.decodeToken(token);
    if (!decoded) return true;
    return decoded.exp * 1000 < Date.now();
  }

  /**
   * Get token expiration time
   */
  static getTokenExpiration(token: string): Date | null {
    const decoded = this.decodeToken(token);
    if (!decoded) return null;
    return new Date(decoded.exp * 1000);
  }

  /**
   * Hash password
   */
  static async hashPassword(password: string): Promise<string> {
    try {
      const saltRounds = config.security.bcryptRounds;
      const hashedPassword = await bcrypt.hash(password, saltRounds);
      return hashedPassword;
    } catch (error) {
      Logger.error('Password hashing failed', error as Error);
      throw new Error('Password hashing failed');
    }
  }

  /**
   * Verify password
   */
  static async verifyPassword(password: string, hashedPassword: string): Promise<boolean> {
    try {
      return await bcrypt.compare(password, hashedPassword);
    } catch (error) {
      Logger.error('Password verification failed', error as Error);
      return false;
    }
  }

  /**
   * Generate API key
   */
  static generateApiKey(userId: string, permissions: string[]): string {
    const payload = {
      sub: userId,
      permissions,
      iss: this.JWT_ISSUER,
      aud: this.JWT_AUDIENCE,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + (365 * 24 * 60 * 60), // 1 year
      jti: uuidv4(),
      token_type: 'api_key',
      scope: permissions,
    };

    try {
      const token = jwt.sign(payload, this.JWT_SECRET, {
        issuer: this.JWT_ISSUER,
        audience: this.JWT_AUDIENCE,
        expiresIn: '365d',
        jwtid: payload.jti,
      });

      Logger.info('API key generated', {
        userId,
        permissions,
        jti: payload.jti,
      });

      return token;
    } catch (error) {
      Logger.error('API key generation failed', error as Error, {
        userId,
        permissions,
      });
      throw new Error('API key generation failed');
    }
  }

  /**
   * Verify API key
   */
  static verifyApiKey(apiKey: string): JWTPayload {
    try {
      const decoded = jwt.verify(apiKey, this.JWT_SECRET, {
        issuer: this.JWT_ISSUER,
        audience: this.JWT_AUDIENCE,
      }) as JWTPayload;

      // Ensure it's an API key
      if (decoded.token_type !== 'api_key') {
        throw new Error('Invalid token type');
      }

      Logger.debug('API key verified', {
        userId: decoded.sub,
        permissions: decoded.permissions,
        jti: decoded.jti,
      });

      return decoded;
    } catch (error) {
      Logger.error('API key verification failed', error as Error);
      throw error;
    }
  }

  /**
   * Extract token from Authorization header
   */
  static extractTokenFromHeader(authHeader: string | undefined): string | null {
    if (!authHeader) return null;

    const parts = authHeader.split(' ');
    if (parts.length !== 2 || parts[0] !== 'Bearer') {
      return null;
    }

    return parts[1];
  }

  /**
   * Parse expiration time string to seconds
   */
  private static parseExpirationTime(expiration: string): number {
    const unit = expiration.slice(-1);
    const value = parseInt(expiration.slice(0, -1));

    switch (unit) {
      case 's':
        return value;
      case 'm':
        return value * 60;
      case 'h':
        return value * 60 * 60;
      case 'd':
        return value * 24 * 60 * 60;
      default:
        return 3600; // Default to 1 hour
    }
  }
}

export default JWTService;
