"use client";

import { useTheme } from "@/components/theme-provider";
import {
  createSupportConversationAction,
  replySupportMessageAction,
  updateSupportStatusAction,
} from "@/app/settings/actions";

type Conversation = {
  id: string;
  subject: string;
  status: "open" | "resolved";
  created_by: string;
  created_at: string;
  updated_at: string;
};

type SupportMessage = {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  created_at: string;
};

export function SettingsWorkspace({
  conversations,
  messages,
  currentUserId,
  isAdmin,
  senderNames,
  timeZone,
}: {
  conversations: Conversation[];
  messages: SupportMessage[];
  currentUserId: string;
  isAdmin: boolean;
  senderNames: Record<string, string>;
  timeZone: string;
}) {
  const { theme, setTheme } = useTheme();

  return (
    <main className="mx-auto max-w-375 px-4 py-6 md:px-8 md:py-8">
      <div className="mb-6 text-xs font-medium text-[#89958e]">
        Workspace <span className="mx-2 text-[#c0c9c4]">/</span>
        <span className="text-[#516158]">Settings</span>
      </div>
      <h1 className="text-[28px] font-semibold tracking-[-0.04em] text-[#1d3026]">
        Settings
      </h1>
      <p className="mt-1.5 text-sm text-[#7b8981]">
        Personalize your workspace and contact pharmacy support.
      </p>

      <section className="mt-6 rounded-2xl border border-[#e7ece9] bg-white p-5 md:p-6">
        <h2 className="text-base font-semibold text-[#1d3026]">Appearance</h2>
        <p className="mt-1 text-sm text-[#7b8981]">
          This preference is saved in this browser.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          {(["light", "dark"] as const).map((option) => (
            <label
              className="flex cursor-pointer items-center gap-2 rounded-xl border border-[#e7ece9] px-4 py-3 text-sm font-medium text-[#35463c]"
              key={option}
            >
              <input
                checked={theme === option}
                name="theme"
                onChange={() => setTheme(option)}
                type="radio"
                value={option}
              />
              {option === "light" ? "Light mode" : "Dark mode"}
            </label>
          ))}
        </div>
      </section>

      <section className="mt-6 grid gap-6 xl:grid-cols-[minmax(300px,0.8fr)_minmax(0,1.2fr)]">
        <div className="rounded-2xl border border-[#e7ece9] bg-white p-5 md:p-6">
          <h2 className="text-base font-semibold text-[#1d3026]">
            Customer support
          </h2>
          <p className="mt-1 text-sm leading-6 text-[#7b8981]">
            {isAdmin
              ? "View and reply to support conversations from your pharmacy team."
              : "Send a private message to your pharmacy administrator. Replies appear here."}
          </p>
          {!isAdmin && (
            <form action={createSupportConversationAction} className="mt-5 space-y-3">
              <label className="block text-xs font-medium text-[#516158]">
                Subject
                <input
                  className="mt-1.5 w-full rounded-xl border border-[#dfe6e2] bg-white px-3 py-2.5 text-sm text-[#24352b] outline-none focus:border-[#07875d]"
                  maxLength={180}
                  name="subject"
                  placeholder="What do you need help with?"
                  required
                />
              </label>
              <label className="block text-xs font-medium text-[#516158]">
                Message
                <textarea
                  className="mt-1.5 min-h-28 w-full resize-y rounded-xl border border-[#dfe6e2] bg-white px-3 py-2.5 text-sm text-[#24352b] outline-none focus:border-[#07875d]"
                  maxLength={5000}
                  name="body"
                  placeholder="Describe the issue..."
                  required
                />
              </label>
              <button
                className="rounded-xl bg-[#07875d] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#066e4c]"
                type="submit"
              >
                Send to admin
              </button>
            </form>
          )}
        </div>

        <div className="space-y-4">
          {conversations.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#dfe6e2] bg-white p-8 text-center text-sm text-[#7b8981]">
              {isAdmin
                ? "No support messages have been received."
                : "No support conversations yet. Send a message if you need help."}
            </div>
          ) : (
            conversations.map((conversation) => {
              const conversationMessages = messages.filter(
                (message) => message.conversation_id === conversation.id,
              );
              return (
                <article
                  className="rounded-2xl border border-[#e7ece9] bg-white p-5 md:p-6"
                  key={conversation.id}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="font-semibold text-[#24352b]">
                        {conversation.subject}
                      </h3>
                      <p className="mt-1 text-xs text-[#849189]">
                        Updated{" "}
                        {new Date(conversation.updated_at).toLocaleString(
                          "en-PK",
                          {
                            dateStyle: "medium",
                            timeStyle: "short",
                            timeZone,
                          },
                        )}
                      </p>
                    </div>
                    <span
                      className={
                        conversation.status === "open"
                          ? "rounded-full bg-[#e8f5ee] px-2.5 py-1 text-xs font-medium text-[#08734f]"
                          : "rounded-full bg-[#f0f2f1] px-2.5 py-1 text-xs font-medium text-[#68756d]"
                      }
                    >
                      {conversation.status === "open" ? "Open" : "Resolved"}
                    </span>
                  </div>

                  <div className="mt-4 space-y-3 border-t border-[#edf0ee] pt-4">
                    {conversationMessages.map((message) => (
                      <div
                        className="rounded-xl bg-[#f5f7f6] p-3"
                        key={message.id}
                      >
                        <div className="flex flex-wrap justify-between gap-2 text-xs">
                          <span className="font-semibold text-[#35463c]">
                            {message.sender_id === currentUserId
                              ? "You"
                              : isAdmin
                                ? senderNames[message.sender_id] ??
                                  "Pharmacy team member"
                                : "Pharmacy support"}
                          </span>
                          <time
                            className="text-[#89958e]"
                            dateTime={message.created_at}
                          >
                            {new Date(message.created_at).toLocaleString(
                              "en-PK",
                              {
                                dateStyle: "medium",
                                timeStyle: "short",
                                timeZone,
                              },
                            )}
                          </time>
                        </div>
                        <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[#516158]">
                          {message.body}
                        </p>
                      </div>
                    ))}
                  </div>

                  <form action={replySupportMessageAction} className="mt-4 flex gap-2">
                    <input
                      name="conversationId"
                      type="hidden"
                      value={conversation.id}
                    />
                    <textarea
                      aria-label={`Reply to ${conversation.subject}`}
                      className="min-h-11 flex-1 resize-y rounded-xl border border-[#dfe6e2] bg-white px-3 py-2.5 text-sm text-[#24352b] outline-none focus:border-[#07875d]"
                      maxLength={5000}
                      name="body"
                      placeholder="Write a reply..."
                      required
                    />
                    <button
                      className="self-end rounded-xl border border-[#dfe6e2] px-4 py-2.5 text-sm font-semibold text-[#35463c] hover:bg-[#f5f7f6]"
                      type="submit"
                    >
                      Reply
                    </button>
                  </form>

                  {isAdmin && (
                    <form
                      action={updateSupportStatusAction}
                      className="mt-3 text-right"
                    >
                      <input
                        name="conversationId"
                        type="hidden"
                        value={conversation.id}
                      />
                      <input
                        name="status"
                        type="hidden"
                        value={conversation.status === "open" ? "resolved" : "open"}
                      />
                      <button
                        className="text-xs font-medium text-[#07875d] hover:underline"
                        type="submit"
                      >
                        {conversation.status === "open"
                          ? "Mark as resolved"
                          : "Reopen conversation"}
                      </button>
                    </form>
                  )}
                </article>
              );
            })
          )}
        </div>
      </section>
    </main>
  );
}
