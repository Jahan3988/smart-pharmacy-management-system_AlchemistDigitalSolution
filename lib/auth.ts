import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { canAccessPath, type AppRole } from "@/lib/authorization.mjs";
import {
  createSupabaseServerClient,
  hasSupabaseConfiguration,
} from "@/lib/supabase/server";

const ACTIVE_PHARMACY_COOKIE = "active_pharmacy_id";

type Profile = {
  id: string;
  full_name: string | null;
  is_active: boolean;
};

type Pharmacy = {
  id: string;
  name: string;
  currency_code: string;
  time_zone: string;
  is_active: boolean;
};

type PharmacyMembership = {
  pharmacy_id: string;
  role: AppRole;
  pharmacy: Pharmacy;
};

export type UserContext = {
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>;
  user: User;
  profile: Profile;
  fullName: string | null;
  displayName: string;
  memberships: PharmacyMembership[];
};

export type PharmacyContext = UserContext & {
  membership: PharmacyMembership;
  pharmacy: Pharmacy;
  role: AppRole;
};

function isAppRole(role: unknown): role is AppRole {
  return role === "admin" || role === "cashier";
}

function getUserFullName(user: User) {
  const metadata = user.user_metadata;
  const fullName =
    (typeof metadata.full_name === "string" && metadata.full_name.trim()) ||
    (typeof metadata.name === "string" && metadata.name.trim());
  if (fullName) return fullName;

  const firstName =
    (typeof metadata.given_name === "string" && metadata.given_name.trim()) ||
    (typeof metadata.first_name === "string" && metadata.first_name.trim());
  const lastName =
    (typeof metadata.family_name === "string" && metadata.family_name.trim()) ||
    (typeof metadata.last_name === "string" && metadata.last_name.trim());

  return [firstName, lastName].filter(Boolean).join(" ");
}

export async function requireUserContext(): Promise<UserContext> {
  if (!hasSupabaseConfiguration()) {
    redirect("/login?error=configuration");
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError && userError.name !== "AuthSessionMissingError") {
    throw new Error(`Unable to validate the Supabase session: ${userError.message}`);
  }
  if (!user) redirect("/login");

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("id, full_name, is_active")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError) {
    throw new Error(`Unable to load the signed-in profile: ${profileError.message}`);
  }
  if (!profile || !profile.is_active) redirect("/no-access?reason=inactive");
  const metadataName = getUserFullName(user);
  const fullName = profile.full_name?.trim() || metadataName;
  const displayName = fullName || user.email || "User";

  const { data: membershipRows, error: membershipsError } = await supabase
    .from("pharmacy_memberships")
    .select("pharmacy_id, role")
    .eq("user_id", user.id)
    .eq("is_active", true);

  if (membershipsError) {
    throw new Error(`Unable to load pharmacy access: ${membershipsError.message}`);
  }

  if (!membershipRows.length) {
    return { supabase, user, profile, fullName: fullName || null, displayName, memberships: [] };
  }

  const pharmacyIds = membershipRows.map((membership) => membership.pharmacy_id);
  const { data: pharmacies, error: pharmaciesError } = await supabase
    .from("pharmacies")
    .select("id, name, currency_code, time_zone, is_active")
    .in("id", pharmacyIds)
    .eq("is_active", true);

  if (pharmaciesError) {
    throw new Error(`Unable to load pharmacy details: ${pharmaciesError.message}`);
  }

  const pharmaciesById = new Map(
    pharmacies.map((pharmacy) => [pharmacy.id, pharmacy]),
  );
  const memberships: PharmacyMembership[] = membershipRows.flatMap((membership) => {
    const pharmacy = pharmaciesById.get(membership.pharmacy_id);
    if (!pharmacy) return [];
    if (!isAppRole(membership.role)) {
      throw new Error("The signed-in user has an unsupported pharmacy role.");
    }
    return [{ pharmacy_id: membership.pharmacy_id, role: membership.role, pharmacy }];
  });

  return { supabase, user, profile, fullName: fullName || null, displayName, memberships };
}

export async function requirePharmacyContext(): Promise<PharmacyContext> {
  const userContext = await requireUserContext();
  if (!userContext.memberships.length) redirect("/setup-pharmacy");

  const cookieStore = await cookies();
  const selectedPharmacyId = cookieStore.get(ACTIVE_PHARMACY_COOKIE)?.value;
  const membership =
    userContext.memberships.length === 1
      ? userContext.memberships[0]
      : userContext.memberships.find(
          (entry) => entry.pharmacy_id === selectedPharmacyId,
        );

  if (!membership) redirect("/select-pharmacy");
  const displayName =
    userContext.fullName ||
    (membership.role === "admin" ? "Admin" : "Cashier");

  return {
    ...userContext,
    displayName,
    membership,
    pharmacy: membership.pharmacy,
    role: membership.role,
  };
}

export async function requireAdminContext(): Promise<PharmacyContext> {
  const context = await requirePharmacyContext();
  if (context.role !== "admin") redirect("/unauthorized");
  return context;
}

export async function requireAuthorizedModule(
  path: string,
): Promise<PharmacyContext> {
  const context = await requirePharmacyContext();
  if (!canAccessPath(context.role, path)) redirect("/unauthorized");
  return context;
}
