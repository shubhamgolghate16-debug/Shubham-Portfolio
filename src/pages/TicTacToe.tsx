import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ArrowLeft, RotateCcw, Trophy } from "lucide-react";

type Mark = "X" | "O";
type Cell = Mark | null;
type Difficulty = "easy" | "medium" | "impossible";

const WIN_LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

const getWinner = (board: Cell[]): { winner: Mark; line: number[] } | null => {
  for (const line of WIN_LINES) {
    const [a, b, c] = line;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { winner: board[a] as Mark, line };
    }
  }
  return null;
};

const availableMoves = (board: Cell[]) =>
  board.reduce<number[]>((moves, cell, i) => (cell === null ? [...moves, i] : moves), []);

const minimax = (board: Cell[], turn: Mark, ai: Mark, depth: number): number => {
  const result = getWinner(board);
  if (result) return result.winner === ai ? 10 - depth : depth - 10;
  const moves = availableMoves(board);
  if (moves.length === 0) return 0;

  const scores = moves.map((move) => {
    const next = [...board];
    next[move] = turn;
    return minimax(next, turn === "X" ? "O" : "X", ai, depth + 1);
  });
  return turn === ai ? Math.max(...scores) : Math.min(...scores);
};

const bestMove = (board: Cell[], ai: Mark): number => {
  const moves = availableMoves(board);
  let best = moves[0];
  let bestScore = -Infinity;
  for (const move of moves) {
    const next = [...board];
    next[move] = ai;
    const score = minimax(next, ai === "X" ? "O" : "X", ai, 0);
    if (score > bestScore) {
      bestScore = score;
      best = move;
    }
  }
  return best;
};

const randomMove = (board: Cell[]): number => {
  const moves = availableMoves(board);
  return moves[Math.floor(Math.random() * moves.length)];
};

// Wins if it can, blocks if it must, otherwise plays randomly.
const mediumMove = (board: Cell[], ai: Mark): number => {
  const opponent: Mark = ai === "X" ? "O" : "X";
  for (const mark of [ai, opponent]) {
    for (const move of availableMoves(board)) {
      const next = [...board];
      next[move] = mark;
      if (getWinner(next)) return move;
    }
  }
  return randomMove(board);
};

const computerMove = (board: Cell[], ai: Mark, difficulty: Difficulty): number => {
  if (difficulty === "easy") return randomMove(board);
  if (difficulty === "medium") return mediumMove(board, ai);
  return bestMove(board, ai);
};

const emptyBoard = (): Cell[] => Array(9).fill(null);

const TicTacToe = () => {
  const [board, setBoard] = useState<Cell[]>(emptyBoard);
  const [playerMark, setPlayerMark] = useState<Mark>("X");
  const [difficulty, setDifficulty] = useState<Difficulty>("medium");
  const [turn, setTurn] = useState<Mark>("X");
  const [score, setScore] = useState({ player: 0, computer: 0, draws: 0 });
  const [round, setRound] = useState(0);

  const computerMark: Mark = playerMark === "X" ? "O" : "X";
  const result = getWinner(board);
  const isDraw = !result && availableMoves(board).length === 0;
  const gameOver = !!result || isDraw;

  useEffect(() => {
    if (gameOver || turn !== computerMark) return;
    const timer = setTimeout(() => {
      const move = computerMove(board, computerMark, difficulty);
      setBoard((prev) => {
        const next = [...prev];
        next[move] = computerMark;
        return next;
      });
      setTurn(playerMark);
    }, 450);
    return () => clearTimeout(timer);
  }, [turn, board, computerMark, playerMark, difficulty, gameOver]);

  useEffect(() => {
    if (!gameOver) return;
    if (isDraw) setScore((s) => ({ ...s, draws: s.draws + 1 }));
    else if (result?.winner === playerMark) setScore((s) => ({ ...s, player: s.player + 1 }));
    else setScore((s) => ({ ...s, computer: s.computer + 1 }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameOver]);

  const handleCellClick = (index: number) => {
    if (gameOver || turn !== playerMark || board[index]) return;
    const next = [...board];
    next[index] = playerMark;
    setBoard(next);
    setTurn(computerMark);
  };

  const newGame = (mark: Mark = playerMark, level: Difficulty = difficulty) => {
    setBoard(emptyBoard());
    setPlayerMark(mark);
    setDifficulty(level);
    setTurn("X");
    setRound((r) => r + 1);
  };

  const resetScore = () => {
    setScore({ player: 0, computer: 0, draws: 0 });
    newGame();
  };

  const status = result
    ? result.winner === playerMark
      ? "You win! 🎉"
      : "Computer wins!"
    : isDraw
      ? "It's a draw."
      : turn === playerMark
        ? "Your turn"
        : "Computer is thinking…";

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <header className="container mx-auto px-6 py-6">
        <Button asChild variant="ghost">
          <Link to="/">
            <ArrowLeft className="mr-2 h-4 w-4" /> Back to portfolio
          </Link>
        </Button>
      </header>

      <main className="flex-1 container mx-auto px-6 pb-16 flex items-start justify-center">
        <Card className="w-full max-w-md shadow-card">
          <CardHeader className="text-center">
            <CardTitle className="text-3xl font-bold">XOXO</CardTitle>
            <CardDescription>Tic-tac-toe against the computer</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="flex justify-center gap-2">
              {(["easy", "medium", "impossible"] as Difficulty[]).map((level) => (
                <Button
                  key={level}
                  size="sm"
                  variant={difficulty === level ? "default" : "outline"}
                  onClick={() => newGame(playerMark, level)}
                  className="capitalize"
                >
                  {level}
                </Button>
              ))}
            </div>

            <div className="flex items-center justify-center gap-3 text-sm text-muted-foreground">
              <span>Play as</span>
              {(["X", "O"] as Mark[]).map((mark) => (
                <Button
                  key={mark}
                  size="sm"
                  variant={playerMark === mark ? "secondary" : "ghost"}
                  onClick={() => newGame(mark)}
                >
                  {mark}
                </Button>
              ))}
              <span className="text-xs">(X goes first)</span>
            </div>

            <p
              className={`text-center text-lg font-medium ${
                result && result.winner === playerMark ? "text-primary" : "text-foreground"
              }`}
              role="status"
            >
              {status}
            </p>

            <div key={round} className="grid grid-cols-3 gap-2 mx-auto w-fit">
              {board.map((cell, i) => {
                const isWinningCell = result?.line.includes(i);
                return (
                  <button
                    key={i}
                    onClick={() => handleCellClick(i)}
                    disabled={gameOver || !!cell || turn !== playerMark}
                    aria-label={`Cell ${i + 1}${cell ? `, ${cell}` : ", empty"}`}
                    className={`h-20 w-20 sm:h-24 sm:w-24 rounded-lg border border-border text-4xl sm:text-5xl font-bold
                      flex items-center justify-center transition-smooth
                      ${isWinningCell ? "bg-primary/20 border-primary" : "bg-card enabled:hover:bg-primary/10"}
                      ${cell === "X" ? "text-primary" : "text-foreground"}
                      disabled:cursor-default`}
                  >
                    {cell}
                  </button>
                );
              })}
            </div>

            <div className="flex justify-center gap-6 text-sm">
              <span className="flex items-center gap-1 text-foreground">
                <Trophy className="h-4 w-4 text-primary" /> You: {score.player}
              </span>
              <span className="text-muted-foreground">Draws: {score.draws}</span>
              <span className="text-foreground">Computer: {score.computer}</span>
            </div>

            <div className="flex justify-center gap-3">
              <Button onClick={() => newGame()}>
                <RotateCcw className="mr-2 h-4 w-4" /> New game
              </Button>
              <Button variant="outline" onClick={resetScore}>
                Reset score
              </Button>
            </div>
          </CardContent>
        </Card>
      </main>
    </div>
  );
};

export default TicTacToe;
