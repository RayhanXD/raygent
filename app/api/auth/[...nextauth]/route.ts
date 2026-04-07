import NextAuth from "next-auth/next";
import type { NextRequest } from "next/server";
import { getAuthOptions } from "@/auth";

type NextAuthRouteHandlerContext = {
  params: Promise<{ nextauth: string[] }> | { nextauth: string[] };
};

export async function GET(req: NextRequest, ctx: NextAuthRouteHandlerContext) {
  return NextAuth(req, ctx, getAuthOptions());
}

export async function POST(req: NextRequest, ctx: NextAuthRouteHandlerContext) {
  return NextAuth(req, ctx, getAuthOptions());
}

