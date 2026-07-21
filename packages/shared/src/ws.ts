import { z } from "zod";

/**
 * WebSocket protocol between the chat drawer (client) and the conversation
 * runtime (server). Client frames go in; server frames stream out.
 */

/** Client → server: the end user sends a message into the conversation. */
export const UserMessageFrameSchema = z.object({
  type: z.literal("user_message"),
  text: z.string(),
});
export type UserMessageFrame = z.infer<typeof UserMessageFrameSchema>;

export const ClientFrameSchema = z.discriminatedUnion("type", [
  UserMessageFrameSchema,
]);
export type ClientFrame = z.infer<typeof ClientFrameSchema>;

/** Server → client: the runtime has entered a node (drives active-node highlight). */
export const NodeTransitionFrameSchema = z.object({
  type: z.literal("node_transition"),
  nodeId: z.string(),
});
export type NodeTransitionFrame = z.infer<typeof NodeTransitionFrameSchema>;

/** Server → client: a streamed token of the current bot message. */
export const BotTokenFrameSchema = z.object({
  type: z.literal("bot_token"),
  nodeId: z.string(),
  token: z.string(),
});
export type BotTokenFrame = z.infer<typeof BotTokenFrameSchema>;

/** Server → client: the current bot message is complete. */
export const BotMessageEndFrameSchema = z.object({
  type: z.literal("bot_message_end"),
  nodeId: z.string(),
});
export type BotMessageEndFrame = z.infer<typeof BotMessageEndFrameSchema>;

/** Server → client: the conversation reached a terminal node and ended cleanly. */
export const ConversationEndFrameSchema = z.object({
  type: z.literal("conversation_end"),
});
export type ConversationEndFrame = z.infer<typeof ConversationEndFrameSchema>;

/**
 * Server → client: the conversation reached an Escalate node and ended in the
 * terminal "escalated" state. Distinct from `conversation_end` so the chat drawer
 * can show a handoff banner rather than a plain end-of-conversation state.
 */
export const ConversationEscalatedFrameSchema = z.object({
  type: z.literal("escalated"),
});
export type ConversationEscalatedFrame = z.infer<
  typeof ConversationEscalatedFrameSchema
>;

/** Server → client: an error occurred; the conversation is ended. */
export const ErrorFrameSchema = z.object({
  type: z.literal("error"),
  message: z.string(),
});
export type ErrorFrame = z.infer<typeof ErrorFrameSchema>;

export const ServerFrameSchema = z.discriminatedUnion("type", [
  NodeTransitionFrameSchema,
  BotTokenFrameSchema,
  BotMessageEndFrameSchema,
  ConversationEndFrameSchema,
  ConversationEscalatedFrameSchema,
  ErrorFrameSchema,
]);
export type ServerFrame = z.infer<typeof ServerFrameSchema>;
