import { AppShell } from "@/components/app-shell";
import { SettingsWorkspace } from "@/components/settings-workspace";
import { requireAuthorizedModule } from "@/lib/auth";

export default async function SettingsPage() {
  const context = await requireAuthorizedModule("/settings");
  const { data: conversations, error: conversationsError } = await context.supabase
    .from("support_conversations")
    .select("id, subject, status, created_by, created_at, updated_at")
    .eq("pharmacy_id", context.pharmacy.id)
    .order("updated_at", { ascending: false });

  if (conversationsError) {
    throw new Error(`Unable to load support conversations: ${conversationsError.message}`);
  }

  const conversationIds = conversations.map((conversation) => conversation.id);
  const messages = conversationIds.length
    ? await context.supabase
        .from("support_messages")
        .select("id, conversation_id, sender_id, body, created_at")
        .eq("pharmacy_id", context.pharmacy.id)
        .in("conversation_id", conversationIds)
        .order("created_at", { ascending: true })
    : { data: [], error: null };

  if (messages.error) {
    throw new Error(`Unable to load support messages: ${messages.error.message}`);
  }

  const senderIds = [...new Set((messages.data ?? []).map((message) => message.sender_id))];
  const senderProfiles =
    context.role === "admin" && senderIds.length
      ? await context.supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", senderIds)
      : { data: [], error: null };

  if (senderProfiles.error) {
    throw new Error(`Unable to load support sender names: ${senderProfiles.error.message}`);
  }

  const senderNames: Record<string, string> = {};
  for (const profile of senderProfiles.data ?? []) {
    senderNames[profile.id] =
      profile.full_name?.trim() || "Pharmacy team member";
  }

  return (
    <AppShell
      role={context.role}
      userName={context.displayName}
      pharmacyName={context.pharmacy.name}
      canSwitchPharmacy={context.memberships.length > 1}
    >
      <SettingsWorkspace
        conversations={conversations}
        messages={messages.data ?? []}
        currentUserId={context.user.id}
        isAdmin={context.role === "admin"}
        senderNames={senderNames}
        timeZone={context.pharmacy.time_zone}
      />
    </AppShell>
  );
}
