// Generated from the live Steve Connect Supabase schema on 2026-12-10.
// Keep this file aligned with database migrations; do not edit live access rules here.
type Timestamp = string;
type UUID = string;
type Table<Row, Insert = Partial<Row>, Update = Partial<Insert>> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

export interface Database {
  public: {
    Tables: {
      profiles: Table<{id:UUID;full_name:string;role:"member"|"designer"|"client"|"admin";approval_status:"pending"|"approved"|"rejected";created_at:Timestamp;avatar_url:string|null}>;
      projects: Table<{id:UUID;owner_id:UUID;title:string;description:string|null;created_at:Timestamp}>;
      project_members: Table<{project_id:UUID;user_id:UUID;member_role:"designer"|"client"|"member";created_at:Timestamp}>;
      project_tasks: Table<{id:UUID;project_id:UUID;milestone_id:UUID|null;title:string;description:string;assignee_id:UUID|null;created_by:UUID;status:string;due_date:string|null;created_at:Timestamp;updated_at:Timestamp}>;
      project_milestones: Table<{id:UUID;project_id:UUID;title:string;description:string;due_date:string|null;status:string;created_by:UUID;created_at:Timestamp}>;
      project_comments: Table<{id:UUID;project_id:UUID;user_id:UUID;content:string;created_at:Timestamp}>;
      project_files: Table<{id:UUID;project_id:UUID;uploaded_by:UUID;file_name:string;storage_path:string;mime_type:string;size_bytes:number;created_at:Timestamp}>;
      project_activity: Table<{id:UUID;project_id:UUID;actor_id:UUID|null;event_type:string;summary:string;created_at:Timestamp}>;
      project_notifications: Table<{id:UUID;user_id:UUID;project_id:UUID;task_id:UUID|null;notification_type:string;message:string;read_at:Timestamp|null;created_at:Timestamp}>;
      community_announcements: Table<{id:UUID;title:string;body:string;is_published:boolean;is_pinned:boolean;created_by:UUID;created_at:Timestamp;updated_at:Timestamp}>;
      direct_messages: Table<{id:UUID;sender_id:UUID;recipient_id:UUID;content:string;created_at:Timestamp}>;
      member_notifications: Table<{id:UUID;user_id:UUID;notification_type:string;title:string;message:string;read_at:Timestamp|null;created_at:Timestamp}>;
      notification_preferences: Table<{user_id:UUID;email:string;email_enabled:boolean;push_enabled:boolean;push_enabled_at:Timestamp|null;updated_at:Timestamp}>;
      push_subscriptions: Table<{id:UUID;user_id:UUID;endpoint:string;p256dh:string;auth:string;created_at:Timestamp;updated_at:Timestamp}>;
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
