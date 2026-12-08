"""Original synthetic inputs for the pre-implementation Android control trial."""


def swipe(dx, dy, ms):
    if ms > 700 or abs(dx) < 56 or abs(dx) < abs(dy) * 1.5:
        return None
    return 1 if dx < 0 else -1


def adjacent(positions, cursor, delta):
    target = positions.index(cursor) + delta
    return positions[target] if 0 <= target < len(positions) else None


cases = [(-120, 0, 240, 1), (120, 0, 240, -1), (-20, 0, 240, None),
         (-100, 80, 240, None), (-10, 140, 240, None), (-120, 0, 1000, None)]
for dx, dy, ms, expected in cases:
    assert swipe(dx, dy, ms) == expected
positions = [0, 2, 3]  # Blank row 1 is not a navigation target.
assert adjacent(positions, 0, 1) == 2
assert adjacent(positions, 2, -1) == 0
assert adjacent(positions, 0, -1) is None
assert adjacent(positions, 3, 1) is None
print("PASS: 10 synthetic gesture/navigation cases; native UI arbitration remains to verify.")
