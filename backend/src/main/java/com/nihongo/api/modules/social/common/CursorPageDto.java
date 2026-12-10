package com.nihongo.api.modules.social.common;

import java.util.List;

/**
 * Chuẩn phân trang Cursor dùng chung cho Feed, Comments, Reels và Chat.
 */
public record CursorPageDto<T>(
        List<T> items,
        Long nextCursor,
        boolean hasMore
) {
    public static <T> CursorPageDto<T> of(List<T> items, Long nextCursor, boolean hasMore) {
        return new CursorPageDto<>(items, nextCursor, hasMore);
    }
}
