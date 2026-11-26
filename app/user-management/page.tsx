import { AppShell } from "@/components/app-shell";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getRoleLabel } from "@/lib/authorization.mjs";
import { requireAdminContext } from "@/lib/auth";
import {
  inviteMemberAction,
  updateMemberAction,
  updateMemberNameAction,
} from "@/app/user-management/actions";

const errorMessages: Record<string, string> = {
  "invalid-invite": "Enter a full name, valid email address, and role.",
  "invite-configuration": "Inviting users requires SUPABASE_SERVICE_ROLE_KEY to be set on the server.",
  "invite-failed": "Supabase could not send the invitation. Check the Auth email configuration and try again.",
  "invite-membership-failed": "The invite was sent, but the pharmacy membership was not assigned. Contact an administrator before the invitee signs in.",
  "invalid-profile": "Enter a full name between 1 and 180 characters.",
  "profile-configuration": "Updating member names requires SUPABASE_SERVICE_ROLE_KEY to be set on the server.",
  "profile-not-found": "The member profile could not be found in Supabase.",
  "invalid-membership": "The membership update was invalid.",
  "last-admin": "A pharmacy must keep at least one active administrator.",
  "membership-update-failed": "The membership could not be updated. Check access and try again.",
};

const successMessages: Record<string, string> = {
  invited: "Invitation sent and pharmacy access assigned.",
  updated: "Membership updated.",
  "profile-updated": "Member name updated.",
};

export default async function UserManagementPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; success?: string }>;
}) {
  const context = await requireAdminContext();
  const params = await searchParams;

  const { data: memberships, error: membershipsError } = await context.supabase
    .from("pharmacy_memberships")
    .select("user_id, role, is_active, created_at")
    .eq("pharmacy_id", context.pharmacy.id)
    .order("created_at", { ascending: true });

  if (membershipsError) {
    throw new Error(`Unable to load pharmacy members: ${membershipsError.message}`);
  }

  const userIds = memberships.map((membership) => membership.user_id);
  const { data: profiles, error: profilesError } = userIds.length
    ? await context.supabase
        .from("profiles")
        .select("id, full_name, is_active")
        .in("id", userIds)
    : { data: [], error: null };

  if (profilesError) {
    throw new Error(`Unable to load member profiles: ${profilesError.message}`);
  }

  const profilesById = new Map(
    profiles.map((profile) => [profile.id, profile]),
  );

  return (
    <AppShell
      role={context.role}
      userName={context.displayName}
      pharmacyName={context.pharmacy.name}
      canSwitchPharmacy={context.memberships.length > 1}
    >
      <main className="mx-auto max-w-[1500px] px-4 py-6 md:px-8 md:py-8">
        <div className="mb-6 text-xs font-medium text-[#89958e]">
          Administration <span className="mx-2 text-[#c0c9c4]">/</span>
          <span className="text-[#516158]">User management</span>
        </div>
        <h1 className="text-[28px] font-semibold tracking-[-0.04em] text-[#1d3026]">User management</h1>
        <p className="mt-1.5 text-sm text-[#7b8981]">
          Manage access to {context.pharmacy.name}. Roles apply across all locations in this pharmacy.
        </p>

        {params.error && errorMessages[params.error] && (
          <p className="mt-5 rounded-xl border border-[#f2d8d5] bg-[#fff4f2] px-3.5 py-3 text-xs text-[#a6473d]" role="alert">
            {errorMessages[params.error]}
          </p>
        )}
        {params.success && successMessages[params.success] && (
          <p className="mt-5 rounded-xl border border-[#d9eee2] bg-[#f0f8f3] px-3.5 py-3 text-xs text-[#276d4c]" role="status">
            {successMessages[params.success]}
          </p>
        )}

        <Card className="mt-6">
          <CardHeader>
            <CardTitle>Invite a team member</CardTitle>
            <p className="text-xs text-[#8b9790]">
              Supabase sends the account invitation. The role is assigned to this pharmacy only.
            </p>
          </CardHeader>
          <CardContent>
            <form action={inviteMemberAction} className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_220px_auto]">
              <label>
                <span className="mb-1.5 block text-xs font-medium text-[#405148]">Full name</span>
                <input
                  autoComplete="name"
                  className="h-10 w-full rounded-xl border border-[#dfe7e2] px-3 text-sm outline-none focus:border-[#07875d] focus:ring-2 focus:ring-[#07875d]/15"
                  maxLength={180}
                  name="full_name"
                  placeholder="Full name"
                  required
                />
              </label>
              <label>
                <span className="mb-1.5 block text-xs font-medium text-[#405148]">Email address</span>
                <input
                  autoComplete="email"
                  className="h-10 w-full rounded-xl border border-[#dfe7e2] px-3 text-sm outline-none focus:border-[#07875d] focus:ring-2 focus:ring-[#07875d]/15"
                  name="email"
                  placeholder="teammate@pharmacy.com"
                  required
                  type="email"
                />
              </label>
              <label>
                <span className="mb-1.5 block text-xs font-medium text-[#405148]">Role</span>
                <select
                  className="h-10 w-full rounded-xl border border-[#dfe7e2] bg-white px-3 text-sm outline-none focus:border-[#07875d]"
                  defaultValue="cashier"
                  name="role"
                >
                  <option value="admin">{getRoleLabel("admin")}</option>
                  <option value="cashier">{getRoleLabel("cashier")}</option>
                </select>
              </label>
              <button className="h-10 self-end rounded-xl bg-[#07875d] px-4 text-sm font-semibold text-white hover:bg-[#067650]" type="submit">
                Send invite
              </button>
            </form>
          </CardContent>
        </Card>

        <Card className="mt-5">
          <CardHeader>
            <CardTitle>Pharmacy members</CardTitle>
            <p className="text-xs text-[#8b9790]">{memberships.length} membership(s)</p>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full min-w-[690px] text-left">
              <thead>
                <tr className="border-b border-[#edf1ee] text-[10px] font-semibold uppercase tracking-[0.08em] text-[#98a39c]">
                  <th className="pb-3 pr-4">Member</th>
                  <th className="pb-3 pr-4">Role</th>
                  <th className="pb-3 pr-4">Profile</th>
                  <th className="pb-3 pr-4">Membership</th>
                  <th className="pb-3">Update</th>
                </tr>
              </thead>
              <tbody>
                {memberships.map((membership) => {
                  const profile = profilesById.get(membership.user_id);
                  const memberName =
                    profile?.full_name?.trim() ||
                    (membership.role === "admin" ? "Admin" : "Cashier");
                  return (
                    <tr className="border-b border-[#f0f3f1] last:border-0" key={membership.user_id}>
                      <td className="py-4 pr-4">
                        <span className="block text-xs font-semibold text-[#33443a]">
                          {memberName}
                          {membership.user_id === context.user.id ? " (you)" : ""}
                        </span>
                        <span className="mt-1 block font-mono text-[10px] text-[#98a39c]">{membership.user_id}</span>
                        <form action={updateMemberNameAction} className="mt-2 flex gap-2">
                          <input name="user_id" type="hidden" value={membership.user_id} />
                          <input
                            aria-label={`Full name for ${memberName}`}
                            className="h-8 min-w-0 flex-1 rounded-lg border border-[#dfe7e2] px-2 text-xs outline-none focus:border-[#07875d]"
                            defaultValue={profile?.full_name?.trim() ?? ""}
                            maxLength={180}
                            name="full_name"
                            required
                          />
                          <button
                            className="h-8 shrink-0 rounded-lg border border-[#e1e8e4] px-2 text-[11px] font-semibold text-[#34443b] hover:bg-[#f7faf8]"
                            type="submit"
                          >
                            Save name
                          </button>
                        </form>
                      </td>
                      <td className="py-4 pr-4 text-xs text-[#59675f]">
                        {membership.role === "admin" ? getRoleLabel("admin") : getRoleLabel("cashier")}
                      </td>
                      <td className="py-4 pr-4">
                        <Badge tone={profile?.is_active ? "green" : "red"}>
                          {profile?.is_active ? "Active" : "Inactive"}
                        </Badge>
                      </td>
                      <td className="py-4 pr-4">
                        <Badge tone={membership.is_active ? "green" : "gray"}>
                          {membership.is_active ? "Enabled" : "Disabled"}
                        </Badge>
                      </td>
                      <td className="py-4">
                        <form action={updateMemberAction} className="flex items-center gap-2">
                          <input name="user_id" type="hidden" value={membership.user_id} />
                          <select
                            aria-label={`Role for ${profile?.full_name || membership.user_id}`}
                            className="h-9 rounded-lg border border-[#dfe7e2] bg-white px-2 text-xs"
                            defaultValue={membership.role}
                            name="role"
                          >
                            <option value="admin">Admin</option>
                            <option value="cashier">Cashier</option>
                          </select>
                          <label className="flex items-center gap-1 text-[11px] text-[#59675f]">
                            <input
                              defaultChecked={membership.is_active}
                              name="is_active"
                              type="checkbox"
                            />
                            Enabled
                          </label>
                          <button className="h-9 rounded-lg border border-[#e1e8e4] px-3 text-xs font-semibold text-[#34443b] hover:bg-[#f7faf8]" type="submit">
                            Save
                          </button>
                        </form>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </CardContent>
        </Card>
      </main>
    </AppShell>
  );
}
