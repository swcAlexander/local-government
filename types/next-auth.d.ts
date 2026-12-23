import 'next-auth';

declare module 'next-auth' {
  interface Session {
    twoFactorRequired?: boolean;
    twoFactorCanConfigure?: boolean;
    authSessionId?: string;
    authVersion?: number;
    user: {
      id: string;
      name?: string | null;
      email?: string | null;
      image?: string | null;
    };
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    id?: string;
    authVersion?: number;
    authSessionId?: string;
    firstFactorAt?: number;
    twoFactorRequired?: boolean;
  }
}
