import asyncio

from pokesim.app.manager import _stamp_broker_frames


def test_broker_stamps_each_worker_frame_without_changing_image_bytes():
    source_bytes = (
        b'--pokesimframe\r\nContent-Type: image/png\r\nContent-Length: 3\r\n'
        b'X-PokeSim-Frame-Seq: 7\r\n\r\nimg\r\n'
        b'--pokesimframe\r\nContent-Type: image/png\r\nContent-Length: 4\r\n'
        b'X-PokeSim-Frame-Seq: 8\r\n\r\ntest\r\n'
    )

    async def chunks():
        yield source_bytes[:11]
        yield source_bytes[11:59]
        yield source_bytes[59:]

    async def collect():
        return b''.join([chunk async for chunk in _stamp_broker_frames(chunks())])

    stamped = asyncio.run(collect())
    assert stamped.count(b'X-PokeSim-Broker-Seq:') == 2
    assert b'X-PokeSim-Broker-Seq: 1' in stamped
    assert b'X-PokeSim-Broker-Seq: 2' in stamped
    assert b'X-PokeSim-Broker-Time:' in stamped
    assert b'\r\n\r\nimg\r\n' in stamped
    assert b'\r\n\r\ntest\r\n' in stamped
