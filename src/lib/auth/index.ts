import NextAuth, { type NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import { prisma } from "@/lib/prisma";
import { verifyPassword } from "@/lib/auth/password";
import { AccountStatus } from "@prisma/client";

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: "credentials",
      credentials: {
        email:    { label: "Email",    type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null;

        const user = await prisma.user.findUnique({
          where: { email: credentials.email },
          select: {
            id:            true,
            email:         true,
            passwordHash:  true,
            role:          true,
            adminLevel:    true,
            status:        true,
            firstName:     true,
            lastName:      true,
            mustChangePass:true,
            communityId:   true,
          },
        });

        if (!user) return null;

        const valid = await verifyPassword(credentials.password, user.passwordHash);
        if (!valid) return null;

        if (
          user.status === AccountStatus.SUSPENDED ||
          user.status === AccountStatus.DELETED
        ) {
          throw new Error("ACCOUNT_INACTIVE");
        }

        await prisma.user.update({
          where: { id: user.id },
          data:  { lastLoginAt: new Date() },
        });

        return {
          id:            user.id,
          email:         user.email,
          name:          `${user.firstName} ${user.lastName}`,
          role:          user.role,
          adminLevel:    user.adminLevel ?? null,
          status:        user.status,
          mustChangePass:user.mustChangePass,
          communityId:   user.communityId,
        };
      },
    }),
  ],
  pages: {
    signIn:  "/login",
    error:   "/login",
  },
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id            = user.id;
        token.role          = (user as any).role;
        token.adminLevel    = (user as any).adminLevel;
        token.status        = (user as any).status;
        token.mustChangePass= (user as any).mustChangePass;
        token.communityId   = (user as any).communityId;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        (session.user as any).id            = token.id;
        (session.user as any).role          = token.role;
        (session.user as any).adminLevel    = token.adminLevel;
        (session.user as any).status        = token.status;
        (session.user as any).mustChangePass= token.mustChangePass;
        (session.user as any).communityId   = token.communityId;
      }
      return session;
    },
  },
  session: { strategy: "jwt" },
  secret: process.env.NEXTAUTH_SECRET,
};

export default NextAuth(authOptions);
