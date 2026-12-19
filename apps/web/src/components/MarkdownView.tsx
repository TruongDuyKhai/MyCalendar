import Markdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';

const REMARK_PLUGINS = [remarkGfm];

// HTML thô trong markdown được hiển thị như chữ (react-markdown không render HTML),
// link "javascript:" bị lọc bởi urlTransform mặc định.
const COMPONENTS: Components = {
  a: ({ node: _node, ...props }) => <a {...props} target="_blank" rel="noopener noreferrer" />,
};

/** Hiển thị markdown (GFM: bảng, checklist, gạch ngang, tự nhận link). */
export function MarkdownView(props: { children: string; className?: string }) {
  return (
    <div className={`markdown ${props.className ?? ''}`}>
      <Markdown remarkPlugins={REMARK_PLUGINS} components={COMPONENTS}>
        {props.children}
      </Markdown>
    </div>
  );
}
