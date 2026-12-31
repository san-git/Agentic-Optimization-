Review {candidates}. Each folder here is a separate attempt at the same spec, in `products/{name}/`.
You do not know who built them. Judge only what they do.

Try to break them. Run each one the way a user would, and check every acceptance criterion, edge cases included.

Report a bug only if it breaks an acceptance criterion, a real user could run into it, and you can prove it.
Nobody clicks a button nine quadrillion times. The proof, `repro`, is a
self-contained ES module. The factory runs it with Node from the root of a fresh copy of the candidate.
It must exit with code {bugExitCode} if the bug is there and 0 if it is not. Run it yourself first, against
the candidate, from its root. A script that crashes, hangs or needs anything from this folder proves nothing.
If it starts a server, it must stop it too, and use the `PORT` variable. Style and taste are not bugs.

Then name the attempt you would rather maintain. An empty list of findings is a good answer.

<spec>
{spec}
</spec>
