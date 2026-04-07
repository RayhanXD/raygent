import type { NextAuthOptions } from "next-auth";
import GitHubProvider from "next-auth/providers/github";

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

/**
 * Central Auth config.
 *
 * Security invariant:
 * - GitHub OAuth access token is stored in the JWT (server-readable),
 * - and is intentionally NOT surfaced on the Session object (browser-readable).
 */
export function getAuthOptions(): NextAuthOptions {
  return {
    secret: requireEnv("AUTH_SECRET"),
    session: { strategy: "jwt" },
    providers: [
      GitHubProvider({
        clientId: requireEnv("AUTH_GITHUB_ID"),
        clientSecret: requireEnv("AUTH_GITHUB_SECRET"),
        authorization: { params: { scope: "repo" } },
      }),
    ],
    debug: false,
    callbacks: {
      async jwt({ token, account }) {
        if (account?.provider === "github" && account.access_token) {
          token.githubAccessToken = account.access_token;
        }
        return token;
      },
      async session({ session }) {
        // Never attach githubAccessToken to session.
        return session;
      },
    },
  };
}

// Spec-shaped exports (server-side session access is done via next-auth/jwt getToken).
export const auth = () => {
  throw new Error(
    "Use getToken() from next-auth/jwt in Route Handlers (NextAuth v4 in this repo)."
  );
};

// These are placeholders to match the desired public surface from the spec.
// In next-auth v4, signIn/signOut are typically used client-side from `next-auth/react`.
// Server routes should use redirects to `/api/auth/signin` and `/api/auth/signout`.
export const signIn = () => {
  throw new Error(
    'Use the built-in route `/api/auth/signin` (next-auth v4) from the browser or redirect server-side.'
  );
};

export const signOut = () => {
  throw new Error(
    'Use the built-in route `/api/auth/signout` (next-auth v4) from the browser or redirect server-side.'
  );
};

