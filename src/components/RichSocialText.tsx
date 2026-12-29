interface RichSocialTextProps {
  text: string;
  onSelectHashtag?: (tag: string) => void;
  onSelectMention?: (username: string) => void;
  className?: string;
}

export function RichSocialText({
  text,
  onSelectHashtag,
  onSelectMention,
  className = '',
}: RichSocialTextProps) {
  if (!text) return null;

  const tokens = text.split(/(#[a-zA-Z0-9_]{1,40}|@[a-zA-Z0-9_.]{2,32})/g);

  return (
    <span className={className}>
      {tokens.map((part, idx) => {
        if (part.startsWith('#') && part.length > 1) {
          const cleanTag = part.slice(1).toLowerCase();
          return (
            <button
              key={`${idx}-${part}`}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelectHashtag?.(cleanTag);
              }}
              className="text-teal-600 dark:text-teal-400 hover:underline font-medium"
            >
              {part}
            </button>
          );
        }
        if (part.startsWith('@') && part.length > 2) {
          const cleanUser = part.slice(1).toLowerCase();
          return (
            <button
              key={`${idx}-${part}`}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelectMention?.(cleanUser);
              }}
              className="text-sky-600 dark:text-sky-400 hover:underline font-medium"
            >
              {part}
            </button>
          );
        }
        return <span key={`${idx}-txt`}>{part}</span>;
      })}
    </span>
  );
}
