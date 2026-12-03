export interface ParsedSseEvent {
  id?: string;
  event: string;
  data: string;
}

/**
 * Incremental RFC 8895 / WHATWG Server-Sent Events parser supporting multi-chunk streams,
 * CRLF/LF line endings, comments, event IDs, and multi-line data blocks.
 */
export function createSseFrameParser(onEvent: (event: ParsedSseEvent) => void): {
  feed: (chunk: string) => void;
  reset: () => void;
} {
  let buffer = '';
  let currentEvent = 'message';
  let currentId: string | undefined;
  let dataLines: string[] = [];

  const dispatchIfReady = () => {
    if (dataLines.length === 0 && currentId === undefined && currentEvent === 'message') {
      return;
    }
    const data = dataLines.join('\n');
    onEvent({
      ...(currentId !== undefined ? { id: currentId } : {}),
      event: currentEvent || 'message',
      data
    });
    currentEvent = 'message';
    currentId = undefined;
    dataLines = [];
  };

  const processLine = (rawLine: string) => {
    const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
    if (line === '') {
      dispatchIfReady();
      return;
    }
    if (line.startsWith(':')) {
      return;
    }

    const colonIndex = line.indexOf(':');
    const field = colonIndex === -1 ? line : line.slice(0, colonIndex);
    let value = colonIndex === -1 ? '' : line.slice(colonIndex + 1);
    if (value.startsWith(' ')) {
      value = value.slice(1);
    }

    if (field === 'event') {
      currentEvent = value;
    } else if (field === 'data') {
      dataLines.push(value);
    } else if (field === 'id' && !value.includes('\u0000')) {
      currentId = value;
    }
  };

  return {
    feed(chunk: string) {
      buffer += chunk;
      let newlineIdx = buffer.indexOf('\n');
      while (newlineIdx !== -1) {
        const line = buffer.slice(0, newlineIdx);
        buffer = buffer.slice(newlineIdx + 1);
        processLine(line);
        newlineIdx = buffer.indexOf('\n');
      }
    },
    reset() {
      buffer = '';
      currentEvent = 'message';
      currentId = undefined;
      dataLines = [];
    }
  };
}
