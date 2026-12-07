// src/server/auth.cli.ts

import { betterAuth } from "better-auth";
import { admin } from "better-auth/plugins";
import { passkey } from "@better-auth/passkey";

import {
  ac,
  root,
  seniorStaff,
  staff,
  user,
} from "./lib/permissions";

export const auth = betterAuth({
  baseURL: "http://localhost:3000",

  emailAndPassword: {
    enabled: true,
  },

  plugins: [
    admin({
      ac,
      roles: {
        root,
        senior_staff: seniorStaff,
        staff,
        user,
      },
      defaultRole: "user",
    }),
    passkey(),
  ],
});