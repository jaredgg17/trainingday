import NextAuth, { DefaultSession } from 'next-auth';
import Credentials from 'next-auth/providers/credentials';
import Google from 'next-auth/providers/google';
import bcrypt from 'bcryptjs';
import pool from '@/lib/db';
import { generateDisplayId, isDisplayIdCollision } from '@/lib/display-id';

declare module 'next-auth' {
  interface Session {
    user: { id: string } & DefaultSession['user'];
  }
}

const nextAuth = NextAuth({
  providers: [
    Google({
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    }),
    Credentials({
      credentials: {
        email: { label: 'Email', type: 'email' },
        password: { label: 'Password', type: 'password' },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null;

        const result = await pool.query(
          'SELECT id, email, password_hash FROM users WHERE email = $1',
          [credentials.email]
        );
        const user = result.rows[0];
        if (!user || !user.password_hash) return null;

        const valid = await bcrypt.compare(
          credentials.password as string,
          user.password_hash
        );
        if (!valid) return null;

        return { id: user.id, email: user.email };
      },
    }),
  ],
  callbacks: {
    // Upsert the Google user in our DB on every Google sign-in.
    // Does NOT need to return the UUID here — the jwt callback below handles that.
    async signIn({ user, account }) {
      if (account?.provider === 'google' && user.email) {
        // display_id solo se asigna a usuarios NUEVOS: en el camino DO UPDATE
        // (email ya existe) no se toca, así nunca cambia. Reintenta una vez si
        // el aleatorio colisiona con la restricción UNIQUE.
        for (let attempt = 0; ; attempt++) {
          try {
            await pool.query(
              `INSERT INTO users (email, google_id, name, image, email_verified, display_id)
               VALUES ($1, $2, $3, $4, true, $5)
               ON CONFLICT (email)
               DO UPDATE SET
                 google_id     = EXCLUDED.google_id,
                 name          = COALESCE(users.name,  EXCLUDED.name),
                 image         = COALESCE(users.image, EXCLUDED.image),
                 email_verified = true,
                 updated_at    = NOW()`,
              [user.email, account.providerAccountId, user.name ?? null, user.image ?? null, generateDisplayId()]
            );
            break;
          } catch (err) {
            if (isDisplayIdCollision(err) && attempt < 1) continue;
            console.error('[Google signIn] DB error:', err);
            return false;
          }
        }
      }
      return true;
    },

    // `account` is only present on the very first sign-in call — never on token
    // refreshes or session reads. So the DB query below runs exactly once per login.
    async jwt({ token, user, account }) {
      if (account?.provider === 'google' && user?.email) {
        // Look up the UUID we just upserted (the signIn callback ran first)
        try {
          const result = await pool.query(
            'SELECT id FROM users WHERE email = $1',
            [user.email]
          );
          token.id = result.rows[0]?.id;
        } catch (err) {
          console.error('[Google jwt] DB lookup error:', err);
        }
      } else if (user?.id) {
        // Credentials provider: authorize() already returns our UUID
        token.id = user.id;
      }
      return token;
    },

    session({ session, token }) {
      if (token.id) session.user.id = token.id as string;
      return session;
    },
  },
  pages: {
    signIn: '/',
  },
  session: { strategy: 'jwt' },
});

export const { handlers, auth, signIn, signOut } = nextAuth;
export const { GET, POST } = nextAuth.handlers;
