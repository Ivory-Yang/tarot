"""Run with python3 blender/test_motion.py. Only NumPy and motion.py are needed.

Sample Deal.pose and the linear key interpolation used by build_scene.bake
at every quarter frame. The boxes include the rounded corners and bevels,
so separation also guarantees mesh clearance at those samples.
"""
import unittest

import numpy as np

if __package__:
    from . import motion
else:
    import motion


HALF = np.array([motion.W, motion.H, motion.THICKNESS]) / 2
EPS = 1e-9  # scene units; touching faces are allowed
SUBSTEPS = 4
N = motion.N


def axes(poses):
    """World directions of local X, Y, Z as rows, i.e. (Rz @ Ry).T."""
    tilt, angle = poses[..., 3], poses[..., 4]
    s, c = np.sin(tilt), np.cos(tilt)
    a, b = np.sin(angle), np.cos(angle)
    return np.stack((c*b, c*a, -s, -a, b, np.zeros_like(a), s*b, s*a, c),
                    axis=-1).reshape(*tilt.shape, 3, 3)


def sat(delta, first, second):
    """Minimum signed overlap on all 15 separating axes for each box pair."""
    cross = np.cross(first[:, :, None], second[:, None, :]).reshape(-1, 9, 3)
    directions = np.concatenate((first, second, cross), axis=1)
    length = np.linalg.norm(directions, axis=2)
    valid = length > 1e-12  # a parallel edge pair has no cross-product axis
    directions /= np.where(valid, length, 1)[..., None]
    radius_a = np.abs(directions @ first.swapaxes(1, 2)) @ HALF
    radius_b = np.abs(directions @ second.swapaxes(1, 2)) @ HALF
    distance = np.abs(np.einsum('ijk,ik->ij', directions, delta))
    return np.where(valid, radius_a + radius_b - distance, np.inf).min(axis=1)


def check_clearance(poses, basis, frames):
    centers = poses[..., :3]
    extents = HALF @ np.abs(basis)
    bottom = centers[..., 2] - extents[..., 2]
    if bottom.min() < -EPS:
        k, i = np.unravel_index(bottom.argmin(), bottom.shape)
        raise AssertionError(f'frame={frames[k]:g}, card={i}, '
                             f'table penetration={-bottom[k, i]:.9f}')

    # Broad phase: test all 3,003 unordered pairs against the world AABBs.
    # Check Z first to cheaply discard the many separated layers of a stack.
    lo, hi = centers - extents, centers + extents
    mask = np.triu(hi[:, :, None, 2] > lo[:, None, :, 2], k=1)
    mask &= hi[:, None, :, 2] > lo[:, :, None, 2]
    for axis in (0, 1):
        mask &= hi[:, :, None, axis] > lo[:, None, :, axis]
        mask &= hi[:, None, :, axis] > lo[:, :, None, axis]
    k, i, j = np.nonzero(mask)
    if not len(k):
        return

    # Narrow phase: shingled neighbours often overlap in all world axes
    # but are already separated along the first card's face normal.
    delta = centers[k, j] - centers[k, i]
    normal, other = basis[k, i, 2], basis[k, j]
    radius = HALF[2] + np.abs(np.einsum('ijk,ik->ij', other, normal)) @ HALF
    pending = np.flatnonzero(np.abs(np.einsum('ij,ij->i', delta, normal)) < radius)
    if len(pending):
        depth = sat(delta[pending], basis[k[pending], i[pending]], other[pending])
        if depth.max() > EPS:
            p = pending[depth.argmax()]
            raise AssertionError(f'frame={frames[k[p]]:g}, cards={i[p]},{j[p]}, '
                                 f'box penetration={depth.max():.9f}')


def deals():
    source = motion.demo()
    yield 'demo', source
    # Alternate sides in the original deck so even the extreme cuts and
    # selections spanning the cut include both possible face orientations.
    deck = [dict(id=card['id'], side=('upright', 'reversed')[i % 2])
            for i, card in enumerate(source['deck'])]
    for name, cut, picks in (
        ('single-left', 1, [0]),
        ('single-right', 77, [77]),
        ('adjacent-across-cut', 39, [37, 38, 39, 40, 41]),
        ('adjacent-reverse-order', 39, [41, 40, 39, 38, 37]),
        ('alternating-edges', 77, [77, 0, 76, 1, 40]),
        ('right-edge-first', 1, [77, 76, 75, 74, 73]),
    ):
        yield name, dict(version=1, deck=deck, cut=cut, picks=picks,
                         slots=[str(rank + 1) for rank in range(len(picks))])


class MotionTest(unittest.TestCase):
    def test_geometry_controls(self):
        # Parallel boxes separated, touching, and penetrating by 1/4 thickness.
        poses = np.zeros((3, 5))
        poses[:, 2] = motion.THICKNESS * np.array([2., 1., .75])
        basis = axes(poses)
        np.testing.assert_allclose(sat(poses[:, :3], basis, basis),
                                   motion.THICKNESS * np.array([-1., 0., .25]))
        # All six face normals overlap; only an edge cross product separates.
        pair = np.array([[0, 0, 0, -1.33, -1.70], [1.72, -.38, -.64, -1, 2.22]])
        u = axes(pair)
        self.assertLess(sat(pair[1:, :3], u[:1], u[1:])[0], -.1)
        pair[:] = 0
        pair[:, 2] = 1
        for symptom, z in (('box', 1.0), ('table', 0.0)):
            pair[1, 2] = z
            with self.assertRaisesRegex(AssertionError, symptom + ' penetration'):
                check_clearance(pair[None], axes(pair[None]), [1])

    def test_deals(self):
        for name, source in deals():
            with self.subTest(case=name, cut=source['cut'], picks=source['picks']):
                self.check_deal(source)

    def check_deal(self, source):
        deal = motion.Deal(source)
        order = list(range(N))
        cut = source['cut']
        after_cut = order[cut:] + order[:cut]
        picked = [after_cut[p] for p in source['picks']]
        self.assertEqual(deal.cards, source['deck'])
        self.assertEqual(deal.selected, picked)
        self.assertEqual(deal.slots, source['slots'])
        frames = np.arange(SUBSTEPS, SUBSTEPS * deal.end + 1) / SUBSTEPS
        poses = np.array([[deal.pose(i, f) for i in order] for f in frames.tolist()])
        self.assertTrue(np.isfinite(poses).all())
        basis = axes(poses)
        def verify(samples, directions, times):
            for start in range(0, len(times), 32):
                chunk = slice(start, start + 32)
                check_clearance(samples[chunk], directions[chunk], times[chunk])

        verify(poses, basis, frames)
        # Blender linearly interpolates each Euler angle and coordinate
        # between integer keys. Only repeat tests for changed poses.
        keys = poses[::SUBSTEPS]
        k = frames.astype(int) - 1
        alpha = (frames % 1)[:, None, None]
        baked = keys[k] + alpha * (keys[np.minimum(k+1, len(keys)-1)] - keys[k])
        changed = np.any(baked != poses, axis=(1, 2))
        with self.subTest(interpolation='baked-linear'):
            verify(baked[changed], axes(baked[changed]), frames[changed])

        # Compare the physical arrangement against the exported deck, not
        # just the index arithmetic in Deal.selected.
        def at(f):
            return poses[(f - 1) * SUBSTEPS]

        for frame, expected in ((1, order[::2] + order[1::2]),
                                (76, order), (126, after_cut)):
            self.assertEqual(np.argsort(-at(frame)[:, 2]).tolist(), expected)
        fan = at(168)
        self.assertEqual(np.argsort(fan[:, 0]).tolist(), after_cut)
        draw = poses[(frames >= 168) & (frames <= deal.landing), :, :3]
        moved = np.linalg.norm(draw - fan[:, :3], axis=2) > .1
        self.assertEqual(set(np.flatnonzero(moved.any(axis=0))), set(picked))
        self.assertTrue((np.diff(np.argmax(moved[:, picked], axis=0)) > 0).all())
        final = poses[-1]
        self.assertEqual(sorted(picked, key=lambda i: final[i, 0]), picked)
        self.assertTrue(np.allclose(final[picked, 1], final[picked[0], 1]))

        # Local +Z is the back, -Z the printed face, and +Y the top of
        # the artwork. A reversed card must retain that orientation throughout.
        side = np.array([1 if c['side'] == 'upright' else -1 for c in source['deck']])
        self.assertTrue((basis[..., 1, 1] * side > 0).all())
        visible = basis[..., 2, 2] < 0
        self.assertFalse(visible[frames <= deal.reveal].any())
        self.assertEqual(set(np.flatnonzero(visible[-1])), set(picked))
        self.assertFalse((visible[:-1] & ~visible[1:]).any())
        first_face = np.argmax(visible[:, picked], axis=0)
        self.assertTrue((np.diff(first_face) > 0).all())
        np.testing.assert_allclose(basis[-1, picked, 2, 2], -1, atol=EPS)
        np.testing.assert_allclose(basis[-1, picked, 1, 1], side[picked], atol=EPS)


if __name__ == '__main__':
    unittest.main(verbosity=2)
