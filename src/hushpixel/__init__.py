"""Hushpixel: hide encrypted messages in images that survive social-media recompression."""
from .core import DEFAULT_STRENGTH, MAX_MESSAGE, MessageTooLong, embed, extract, message_bytes

__all__ = ["embed", "extract", "message_bytes", "MessageTooLong", "MAX_MESSAGE", "DEFAULT_STRENGTH"]
__version__ = "1.0.0"
