import type { NextAuthOptions } from 'next-auth';
import CredentialsProvider from 'next-auth/providers/credentials';
import GoogleProvider from 'next-auth/providers/google';
import bcrypt from 'bcryptjs';
import connectMongoDB from '@/libs/mongodb';
import User from '@/libs/models/user';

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

        await connectMongoDB();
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

      await connectMongoDB();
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
    async jwt({ token, user }) {
      if (user?.id) token.id = user.id;
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.id as string;
      }
      return session;
    },
  },
  pages: {},
  secret: process.env.NEXTAUTH_SECRET,
};
