import socket

from pokesim.app.manager import DESKTOP_PORT, bind_listener


def test_desktop_port_defaults_to_8000():
    assert DESKTOP_PORT == 8000


def test_desktop_listener_uses_the_preferred_port_when_available():
    probe = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    probe.bind(('127.0.0.1', 0))
    preferred = probe.getsockname()[1]
    probe.close()

    listener = bind_listener('127.0.0.1', preferred, fallback=True, fallback_count=2)
    try:
        assert listener.getsockname() == ('127.0.0.1', preferred)
    finally:
        listener.close()


def test_desktop_listener_falls_back_when_the_preferred_port_is_busy():
    occupied = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    occupied.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    occupied.bind(('127.0.0.1', 0))
    occupied.listen(1)
    preferred = occupied.getsockname()[1]

    listener = bind_listener('127.0.0.1', preferred, fallback=True, fallback_count=3)
    try:
        assert listener.getsockname() == ('127.0.0.1', preferred + 1)
    finally:
        listener.close()
        occupied.close()


def test_explicit_port_does_not_silently_fall_back():
    occupied = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    occupied.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    occupied.bind(('127.0.0.1', 0))
    occupied.listen(1)
    preferred = occupied.getsockname()[1]

    try:
        try:
            bind_listener('127.0.0.1', preferred)
        except OSError:
            pass
        else:
            raise AssertionError('An explicitly requested busy port should fail')
    finally:
        occupied.close()
