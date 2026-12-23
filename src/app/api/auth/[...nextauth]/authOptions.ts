import type { NextAuthOptions } from 'next-auth';
import CredentialsProvider from 'next-auth/providers/credentials';
import GoogleProvider from 'next-auth/providers/google';
import bcrypt from 'bcryptjs';
import User from '@/libs/models/user';
import { randomBytes } from 'crypto';
import { connectAuthDB, verifyTwoFactor } from '@/libs/two-factor';

const CHALLENGE_LIFETIME = 5 * 60 * 1000;
const RECENT_LOGIN_LIFETIME = 10 * 60 * 1000;

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: 'Email',
      credentials: {
        email: { label: 'Email', type: 'email' },
        password: { label: 'Password', type: 'password' },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials.password) return null;

        await connectAuthDB();
        const user = await User.findOne({ email: credentials.email.toLowerCase() });
        if (!user?.password) return null;

        const valid = await bcrypt.compare(credentials.password, user.password);
        if (!valid) return null;

        return {
          id: user._id.toString(),
          name: user.email,
          email: user.email,
          image: user.avatarURL || null,
        };
      },
    }),
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID || '',
      clientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
    }),
  ],
  session: {
    strategy: 'jwt',
  },
  callbacks: {
    async signIn({ account, profile, user }) {
      if (account?.provider !== 'google') return true;
      const googleProfile = profile as {
        email?: string;
        picture?: string;
      };
      if (!googleProfile.email) return false;

      await connectAuthDB();
      const existing = await User.findOne({ email: googleProfile.email.toLowerCase() });
      if (existing) {
        existing.googleId = account.providerAccountId;
        if (googleProfile.picture && !existing.avatarURL) {
          existing.avatarURL = googleProfile.picture;
        }
        existing.verify = true;
        await existing.save();
        user.id = existing._id.toString();
        return true;
      }

      const created = await User.create({
        email: googleProfile.email.toLowerCase(),
        googleId: account.providerAccountId,
        avatarURL: googleProfile.picture,
        verify: true,
      });
      user.id = created._id.toString();
      return true;
    },
    async jwt({ token, user, trigger, session }) {
      if (user?.id) {
        token.id = user.id;
        token.authSessionId = randomBytes(24).toString('base64url');
        token.firstFactorAt = Date.now();
      }
      if (!token.id) throw new Error('Missing authentication identity');
      await connectAuthDB();
      const current = await User.findById(token.id).select('authVersion twoFactorEnabled')
        .lean<{ authVersion?: number; twoFactorEnabled?: boolean } | null>();
      if (!current) throw new Error('Authentication user not found');
      const version = current.authVersion ?? 0;
      if (user?.id) {
        token.authVersion = version;
        token.twoFactorRequired = Boolean(current.twoFactorEnabled);
      } else if ((token.authVersion ?? 0) !== version) {
        throw new Error('Authentication session revoked');
      }
      if (token.twoFactorRequired) {
        if (!token.firstFactorAt || Date.now() - token.firstFactorAt > CHALLENGE_LIFETIME) {
          throw new Error('Two-factor challenge expired');
        }
        if (trigger === 'update' && typeof session?.twoFactorCode === 'string') {
          const valid = await verifyTwoFactor(token.id, version, session.twoFactorCode);
          if (valid) token.twoFactorRequired = false;
        }
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.twoFactorRequired ? '' : token.id || '';
      }
      session.twoFactorRequired = Boolean(token.twoFactorRequired);
      session.authVersion = token.authVersion ?? 0;
      session.authSessionId = token.authSessionId;
      session.twoFactorCanConfigure = Boolean(
        !token.twoFactorRequired && token.firstFactorAt &&
        Date.now() - token.firstFactorAt <= RECENT_LOGIN_LIFETIME
      );
      return session;
    },
  },
  pages: {},
  secret: process.env.NEXTAUTH_SECRET,
};
