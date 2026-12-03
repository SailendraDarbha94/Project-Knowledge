import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="notice">
      <h1>Nothing grows here</h1>
      <p>That branch, node or tag isn’t part of the tree.</p>
      <Link href="/">Back to the world tree</Link>
    </div>
  );
}
