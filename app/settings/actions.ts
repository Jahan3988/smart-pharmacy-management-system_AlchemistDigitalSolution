"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdminContext, requireAuthorizedModule } from "@/lib/auth";

const createConversationSchema = z.object({
  subject: z.string().trim().min(1).max(180),
  body: z.string().trim().min(1).max(5000),
});

const replySchema = z.object({
  conversationId: z.string().uuid(),
  body: z.string().trim().min(1).max(5000),
});

const statusSchema = z.object({
  conversationId: z.string().uuid(),
  status: z.enum(["open", "resolved"]),
});

export async function createSupportConversationAction(formData: FormData) {
  const context = await requireAuthorizedModule("/settings");
  const parsed = createConversationSchema.safeParse({
    subject: formData.get("subject"),
    body: formData.get("body"),
  });
  if (!parsed.success) throw new Error("Enter a subject and message to contact support.");

  const { error } = await context.supabase.rpc("create_support_conversation", {
    p_pharmacy_id: context.pharmacy.id,
    p_subject: parsed.data.subject,
    p_body: parsed.data.body,
  });
  if (error) {
    throw new Error(`Unable to send the support message: ${error.message}`);
  }
  revalidatePath("/settings");
}

export async function replySupportMessageAction(formData: FormData) {
  const context = await requireAuthorizedModule("/settings");
  const parsed = replySchema.safeParse({
    conversationId: formData.get("conversationId"),
    body: formData.get("body"),
  });
  if (!parsed.success) throw new Error("Enter a message before replying.");

  const { error } = await context.supabase.from("support_messages").insert({
    pharmacy_id: context.pharmacy.id,
    conversation_id: parsed.data.conversationId,
    sender_id: context.user.id,
    body: parsed.data.body,
  });
  if (error) {
    throw new Error(`Unable to send the support reply: ${error.message}`);
  }
  revalidatePath("/settings");
}

export async function updateSupportStatusAction(formData: FormData) {
  const context = await requireAdminContext();
  const parsed = statusSchema.safeParse({
    conversationId: formData.get("conversationId"),
    status: formData.get("status"),
  });
  if (!parsed.success) throw new Error("The support conversation status is invalid.");

  const { data, error } = await context.supabase
    .from("support_conversations")
    .update({ status: parsed.data.status })
    .eq("id", parsed.data.conversationId)
    .eq("pharmacy_id", context.pharmacy.id)
    .select("id")
    .maybeSingle();
  if (error) {
    throw new Error(`Unable to update the support conversation: ${error.message}`);
  }
  if (!data) {
    throw new Error("The support conversation was not found in this pharmacy.");
  }
  revalidatePath("/settings");
}
