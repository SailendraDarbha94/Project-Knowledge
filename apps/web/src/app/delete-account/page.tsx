import type { Metadata } from 'next';
import Link from 'next/link';
import { DeleteAccountButton } from '@/components/account/DeleteAccountButton';
import { TreeAnchor } from '@/components/universe/TreeProvider';
import { getTree } from '@/lib/api';

export const metadata: Metadata = {
  title: 'Delete your account',
  description: 'How to delete a Yggdrasil account, and what is removed with it.',
};

/**
 * Deleting an account, at an address of its own. Google Play asks for one: a
 * person who no longer has the app must still be able to find this.
 */
export default async function DeleteAccountPage() {
  const tree = await getTree();
  return (
    <div className="notice notice--long">
      <TreeAnchor tree={tree} keep={{ any: true }} />
      <h1>Delete your Yggdrasil account</h1>
      <p>
        Sign in, type your password once more, and it is deleted at once, here and in the app.
        In the app, the same choice is at the foot of the account screen.
      </p>
      <p>
        <strong>Removed for good:</strong> your email address and password, your handle and
        settings, your own trees, the ones you published, your likes and comments, and the
        suggestions and reports you have sent.
      </p>
      <p>
        <strong>Kept for a while:</strong> an internal id and the time of the deletion, with
        nothing that says who you were, so that a device still signed in cannot bring the
        account back.
      </p>
      <p>
        <strong>Kept if the account is suspended when you delete it:</strong> the suspension,
        with its date and reason, under a fingerprint of your email address. The address itself
        is not kept. An account made with that address later starts out suspended, and the
        fingerprint is then removed.
      </p>
      <DeleteAccountButton />
      <Link href="/">Back to the world tree</Link>
    </div>
  );
}
