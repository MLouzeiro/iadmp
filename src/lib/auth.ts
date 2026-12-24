import NextAuth from 'next-auth';
import Credentials from 'next-auth/providers/credentials';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { loadSessionUserState } from '@/lib/session';

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [
    Credentials({
      name: 'credentials',
      credentials: {
        email: { label: 'Email', type: 'email' },
        password: { label: 'Password', type: 'password' },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) {
          return null;
        }

        const user = await prisma.user.findUnique({
          where: { email: credentials.email as string },
          include: {
            organizacoes: { include: { organizacao: { select: { id: true, nome: true } } } },
            congregacao: { select: { id: true, nome: true, organizacaoId: true } },
          },
        });

        if (!user || !user.ativo) {
          return null;
        }

        const isValid = await bcrypt.compare(credentials.password as string, user.passwordHash);

        if (!isValid) {
          return null;
        }

        const orgs = user.organizacoes.map(uo => ({ id: uo.organizacao.id, nome: uo.organizacao.nome }));

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          organizacoes: orgs,
          congregacao: user.congregacao,
        };
      },
    }),
  ],
  session: {
    strategy: 'jwt',
  },
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.role = (user as any).role;
        token.id = (user as any).id;
        token.organizacoes = (user as any).organizacoes || [];
        token.congregacao = (user as any).congregacao || null;
        token.ativo = true;
        return token;
      }

      const userId = (token.id as string | undefined) || (token.sub as string | undefined);
      if (!userId) return null;

      const state = await loadSessionUserState(userId);
      if (!state || !state.ativo) return null;

      token.id = state.id;
      token.role = state.role;
      token.organizacoes = state.organizacoes;
      token.congregacao = state.congregacao;
      token.ativo = state.ativo;
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        (session.user as any).role = token.role;
        (session.user as any).id = token.id;
        (session.user as any).organizacoes = token.organizacoes || [];
        (session.user as any).congregacao = token.congregacao || null;
        (session.user as any).ativo = token.ativo !== false;
      }
      return session;
    },
  },
  pages: {
    signIn: '/admin/login',
  },
  trustHost: true,
});
