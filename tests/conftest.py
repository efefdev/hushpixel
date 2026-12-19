import numpy as np
import pytest


@pytest.fixture(scope="session")
def sample_rgb():
    """Deterministic synthetic photo-like image: gradients, edges and texture."""
    rng = np.random.default_rng(7)
    h, w = 720, 1080
    yy, xx = np.mgrid[0:h, 0:w]
    base = 90 + 60 * np.sin(xx / 97.0) * np.cos(yy / 63.0) + 40 * (xx / w)
    shapes = 70 * ((xx - 700) ** 2 + (yy - 300) ** 2 < 160 ** 2) - 50 * ((xx > 120) & (xx < 380) & (yy > 420))
    texture = np.cumsum(np.cumsum(rng.normal(0, 1, (h, w)), 0), 1)
    texture = 18 * (texture - texture.mean()) / texture.std()
    noise = rng.normal(0, 4, (h, w))
    y = base + shapes + texture + noise
    rgb = np.stack([y + 25 * np.sin(yy / 40.0), y, y - 30 * np.cos(xx / 55.0)], -1)
    return np.clip(rgb, 0, 255).astype(np.uint8)
