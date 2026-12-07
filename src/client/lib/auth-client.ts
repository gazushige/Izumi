import { createAuthClient } from "better-auth/react";

import { adminClient } from "better-auth/client/plugins";

import {
  ac,
  root,
  seniorStaff,
  staff,
  user,
} from "../../server/lib/permissions";

export const authClient = createAuthClient({
  baseURL: window.location.origin,

  plugins: [
    adminClient({
      ac,
      roles: {
        root,
        senior_staff: seniorStaff,
        staff,
        user,
      },
    }),
  ],
});