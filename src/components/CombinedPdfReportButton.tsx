import { useRef, useState } from 'react'
import { GameLineup } from '../domain/GameLineup'
import { GameScore } from '../domain/GameScore'
import {
  PlayerSeasonStats,
  type PlayerGameStats,
} from '../domain/PlayerGameStats'
import type { Player } from '../domain/Player'
import type { GameResult } from './GameResultList'
import FieldError from './FieldError'

type Props = {
  games: GameResult[]
  players: Player[]
  records: PlayerGameStats[]
}

const formatDate = (date: string) => {
  if (!date) return '日付未設定'
  const parsed = new Date(`${date}T00:00:00`)
  return Number.isNaN(parsed.getTime())
    ? date
    : new Intl.DateTimeFormat('ja-JP').format(parsed)
}

const formatRate = (value: number | null) =>
  value === null ? '—' : value.toFixed(3).replace(/^0(?=\.)/, '')

const formatInnings = (outs: number) => `${Math.floor(outs / 3)}.${outs % 3}`

function CombinedPdfReportButton({ games, players, records }: Props) {
  const reportRef = useRef<HTMLDivElement>(null)
  const [isExporting, setIsExporting] = useState(false)
  const [error, setError] = useState('')

  const handleExport = async () => {
    const report = reportRef.current
    if (!report) {
      setError('PDFの出力画面を準備できませんでした。')
      return
    }

    setIsExporting(true)
    setError('')
    try {
      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
        import('html2canvas'),
        import('jspdf'),
      ])
      await document.fonts.ready
      const today = new Date()
      const fileDate = [
        today.getFullYear(),
        String(today.getMonth() + 1).padStart(2, '0'),
        String(today.getDate()).padStart(2, '0'),
      ].join('-')
      const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'landscape' })
      const margin = 10
      const contentWidth = pdf.internal.pageSize.getWidth() - margin * 2
      const contentHeight = pdf.internal.pageSize.getHeight() - margin * 2
      const sections = Array.from(report.querySelectorAll<HTMLElement>('.pdf-report-section'))
      let hasPage = false

      for (const section of sections) {
        const canvas = await html2canvas(section, {
            scale: 2,
            backgroundColor: '#ffffff',
            scrollX: 0,
            scrollY: 0,
            windowWidth: Math.max(window.innerWidth, section.scrollWidth),
            windowHeight: Math.max(window.innerHeight, section.scrollHeight),
        })
        const maxPageImageHeight = Math.floor(canvas.width * contentHeight / contentWidth)

        for (let offsetY = 0; offsetY < canvas.height; offsetY += maxPageImageHeight) {
          if (hasPage) pdf.addPage()
          const imageHeight = Math.min(
            Math.ceil(maxPageImageHeight),
            canvas.height - offsetY
          )
          const pageCanvas = document.createElement('canvas')
          pageCanvas.width = canvas.width
          pageCanvas.height = imageHeight
          const context = pageCanvas.getContext('2d')
          if (!context) throw new Error('PDF image canvas could not be created.')

          context.drawImage(
            canvas,
            0,
            offsetY,
            canvas.width,
            imageHeight,
            0,
            0,
            canvas.width,
            imageHeight
          )
          pdf.addImage(
            pageCanvas.toDataURL('image/jpeg', 0.96),
            'JPEG',
            margin,
            margin,
            contentWidth,
            imageHeight * contentWidth / canvas.width,
            undefined,
            'FAST'
          )
          hasPage = true
        }
      }

      if (!hasPage) throw new Error('No report pages were generated.')

      const filename = `野球スコア帳票_${fileDate}.pdf`
      const pdfBlob = pdf.output('blob')
      if (pdfBlob.size === 0) throw new Error('Generated PDF is empty.')

      const downloadUrl = URL.createObjectURL(pdfBlob)
      const downloadLink = document.createElement('a')
      downloadLink.href = downloadUrl
      downloadLink.download = filename
      downloadLink.style.display = 'none'
      document.body.append(downloadLink)
      try {
        downloadLink.click()
      } finally {
        downloadLink.remove()
        window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000)
      }
    } catch (cause) {
      console.error('PDF report generation failed:', cause)
      setError('PDFの作成に失敗しました。時間をおいて再度お試しください。')
    } finally {
      setIsExporting(false)
    }
  }

  return (
    <>
      <div className="pdf-report-action">
        <button
          type="button"
          className="action-button"
          onClick={handleExport}
          disabled={isExporting}
        >
          {isExporting ? 'PDFを作成中…' : '試合結果・メンバー・成績をPDF出力'}
        </button>
        <FieldError message={error} />
      </div>
      <div className="pdf-report-source" aria-hidden="true" ref={reportRef}>
        <section className="pdf-report-section">
          <header className="pdf-report-header">
            <h1>野球スコア・選手記録</h1>
            <p>出力日：{new Intl.DateTimeFormat('ja-JP').format(new Date())}</p>
          </header>
          <h2>試合結果</h2>
          {games.length === 0 ? (
            <p>登録された試合はありません。</p>
          ) : games.map(game => {
            const score = game.homeScores && game.awayScores
              ? new GameScore(game.homeScores, game.awayScores)
              : null
            const lineup = game.lineup
              ? new GameLineup(game.id, game.lineup.teamSide, game.lineup.entries)
              : null
            const lineupTeam = game.lineup?.teamSide === 'home'
              ? game.homeTeam
              : game.awayTeam

            return (
              <article className="pdf-game-record" key={game.id}>
                <h3>{formatDate(game.date)} {game.homeTeam} vs {game.awayTeam}</h3>
                <p>
                  場所：{game.location || '未入力'} / イニング：{game.innings}回 / 天気：{game.weather || '未入力'}
                </p>
                {game.memo && <p>メモ：{game.memo}</p>}
                {score ? (
                  <>
                    <table>
                      <thead>
                        <tr>
                          <th>チーム</th>
                          {score.innings.map(inning => (
                            <th key={inning.inning}>{inning.inning}回</th>
                          ))}
                          <th>計</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <th>{game.homeTeam}</th>
                          {score.innings.map(inning => <td key={inning.inning}>{inning.home}</td>)}
                          <td>{score.homeTotal}</td>
                        </tr>
                        <tr>
                          <th>{game.awayTeam}</th>
                          {score.innings.map(inning => <td key={inning.inning}>{inning.away}</td>)}
                          <td>{score.awayTotal}</td>
                        </tr>
                      </tbody>
                    </table>
                    <p className="pdf-outcome">{score.getResult(game.homeTeam, game.awayTeam)}</p>
                  </>
                ) : (
                  <p>スコア未登録</p>
                )}
                {lineup && (
                  <>
                    <h4>ラインアップ：{lineupTeam}</h4>
                    <table>
                      <thead>
                        <tr><th>区分</th><th>打順</th><th>守備</th><th>選手</th></tr>
                      </thead>
                      <tbody>
                        {[...lineup.starters, ...lineup.reserves].map(entry => (
                          <tr key={entry.playerId}>
                            <td>{entry.role === 'starter' ? 'スタメン' : '控え'}</td>
                            <td>{entry.battingOrder ? `${entry.battingOrder}番` : '—'}</td>
                            <td>{entry.position}</td>
                            <td>
                              {players.find(player => player.id === entry.playerId)?.name ?? '退団選手'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </>
                )}
              </article>
            )
          })}
        </section>

        <section className="pdf-report-section">
          <h2>メンバー一覧</h2>
          {players.length === 0 ? (
            <p>登録された選手はいません。</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>背番号</th><th>選手名</th><th>ポジション</th><th>打席</th><th>投球</th>
                </tr>
              </thead>
              <tbody>
                {players.map(player => (
                  <tr key={player.id}>
                    <td>{player.number}</td>
                    <td>{player.name}</td>
                    <td>{player.position}</td>
                    <td>{player.batHand}</td>
                    <td>{player.throwHand}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="pdf-report-section">
          <h2>選手別通算成績</h2>
          <h3>打撃成績</h3>
          {players.length === 0 ? (
            <p>登録された選手はいません。</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>選手</th><th>試合</th><th>打数</th><th>安打</th><th>二塁打</th>
                  <th>三塁打</th><th>本塁打</th><th>打点</th><th>四球</th><th>三振</th>
                  <th>打率</th><th>出塁率</th><th>長打率</th>
                </tr>
              </thead>
              <tbody>
                {players.map(player => {
                  const stats = new PlayerSeasonStats(
                    records.filter(record => record.playerId === player.id)
                  )
                  return (
                    <tr key={player.id}>
                      <th>#{player.number} {player.name}</th>
                      <td>{stats.games}</td><td>{stats.atBats}</td><td>{stats.hits}</td>
                      <td>{stats.doubles}</td><td>{stats.triples}</td><td>{stats.homeRuns}</td>
                      <td>{stats.runsBattedIn}</td><td>{stats.walks}</td><td>{stats.strikeouts}</td>
                      <td>{formatRate(stats.battingAverage)}</td>
                      <td>{formatRate(stats.onBasePercentage)}</td>
                      <td>{formatRate(stats.sluggingPercentage)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}

          <h3>投手成績</h3>
          {players.length > 0 && (
            <table>
              <thead>
                <tr>
                  <th>投手</th><th>投球回</th><th>自責点</th><th>奪三振</th>
                  <th>被安打</th><th>与四球</th><th>防御率</th><th>WHIP</th>
                </tr>
              </thead>
              <tbody>
                {players.map(player => {
                  const stats = new PlayerSeasonStats(
                    records.filter(record => record.playerId === player.id)
                  )
                  return (
                    <tr key={player.id}>
                      <th>#{player.number} {player.name}</th>
                      <td>{formatInnings(stats.pitchingOuts)}</td>
                      <td>{stats.earnedRuns}</td>
                      <td>{stats.pitchingStrikeouts}</td>
                      <td>{stats.hitsAllowed}</td>
                      <td>{stats.pitchingWalks}</td>
                      <td>{stats.earnedRunAverage?.toFixed(2) ?? '—'}</td>
                      <td>{stats.walksAndHitsPerInningPitched?.toFixed(2) ?? '—'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </>
  )
}

export default CombinedPdfReportButton
