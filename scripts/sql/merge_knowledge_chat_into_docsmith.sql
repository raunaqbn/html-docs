-- Merge the original /ask conversation history into Docsmith's unified chat.
--
-- Knowledge thread UUIDs are reused as chat session UUIDs. This keeps old
-- /ask?thread=... deep links working after that route redirects to /chat.
-- Idempotent: every insert is protected by its primary key.

insert into chat_sessions (
  id,
  user_id,
  title,
  document_id,
  created_at,
  updated_at
)
select
  thread.id,
  thread.user_id,
  thread.title,
  null,
  thread.created_at,
  thread.updated_at
from knowledge_chat_threads thread
on conflict (id) do nothing;

insert into chat_session_messages (
  id,
  session_id,
  role,
  content,
  parts,
  user_id,
  created_at
)
select
  message.id,
  message.thread_id,
  message.role,
  message.content,
  case
    when message.role = 'assistant'
      and jsonb_array_length(coalesce(message.sources, '[]'::jsonb)) > 0
    then jsonb_build_array(
      jsonb_build_object(
        'type', 'tool-searchMyDocuments',
        'toolCallId', 'migrated-knowledge-' || message.id::text,
        'state', 'output-available',
        'input', jsonb_build_object(
          'query', coalesce((
            select previous.content
            from knowledge_chat_messages previous
            where previous.thread_id = message.thread_id
              and previous.role = 'user'
              and previous.created_at < message.created_at
            order by previous.created_at desc
            limit 1
          ), '')
        ),
        'output', jsonb_build_object(
          'query', coalesce((
            select previous.content
            from knowledge_chat_messages previous
            where previous.thread_id = message.thread_id
              and previous.role = 'user'
              and previous.created_at < message.created_at
            order by previous.created_at desc
            limit 1
          ), ''),
          'sources', message.sources
        )
      ),
      jsonb_build_object('type', 'text', 'text', message.content)
    )
    else jsonb_build_array(
      jsonb_build_object('type', 'text', 'text', message.content)
    )
  end,
  case when message.role = 'user' then thread.user_id else null end,
  message.created_at
from knowledge_chat_messages message
join knowledge_chat_threads thread on thread.id = message.thread_id
on conflict (id) do nothing;
