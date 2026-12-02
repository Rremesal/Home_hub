import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { organization } from "better-auth/plugins";
import { APIError } from "better-auth/api";
import { betterAuth } from "better-auth";

import { LOCALES } from "./user/user.schema.ts";
import * as schema from "../../db/schema.ts";
import { config } from "../../config.ts";
import { db } from "../../db/index.ts";

// Households are Better Auth "organizations". The rest of the app calls them households.
export const auth = betterAuth({
  secret: config.BETTER_AUTH_SECRET,
  baseURL: config.BETTER_AUTH_URL,
  trustedOrigins: [config.WEB_ORIGIN],
  database: drizzleAdapter(db, { provider: "pg", schema }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
  },
  user: {
    additionalFields: {
      locale: { type: [...LOCALES], required: false, defaultValue: "nl", input: true },
      // Soft delete. Only set by the app, never by the user at sign-up.
      deactivatedAt: { type: "date", required: false, input: false },
    },
  },
  plugins: [
    organization({
      allowUserToCreateOrganization: true,
      // No email service yet: invitations are accepted via a link shared by the inviter.
      sendInvitationEmail: (data) => {
        console.info(
          `[invite] ${data.email} invited to ${data.organization.name}: ${config.WEB_ORIGIN}/invite/${data.id}`,
        );
        return Promise.resolve();
      },
    }),
  ],
  databaseHooks: {
    session: {
      create: {
        before: async (session) => {
          const account = await db.query.user.findFirst({
            where: { id: session.userId },
            columns: { deactivatedAt: true },
          });
          if (!account || account.deactivatedAt) {
            throw new APIError("FORBIDDEN", { message: "This account has been deactivated." });
          }

          // Pick the user's first household as active when they log in.
          const membership = await db.query.member.findFirst({
            where: { userId: session.userId },
            orderBy: { createdAt: "asc" },
          });
          return { data: { ...session, activeOrganizationId: membership?.organizationId ?? null } };
        },
      },
    },
  },
});

export type Session = typeof auth.$Infer.Session;
