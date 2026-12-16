import { useEffect, useRef, useState } from 'react'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { DoorOpen, Users } from 'lucide-react'
import { supabase } from '@/lib/realtime'
import { createClientId } from '@/lib/utils'
import type { RoomGame } from '@/lib/store'

export type RoomListing = {
  pin: string
  hostName: string
  hostAvatar: string
  rounds?: number
}

type DirectoryPresence = RoomListing

export function RoomRow({ room, label, disabled = false, onJoin }: { room: RoomListing; label?: string; disabled?: boolean; onJoin: () => void }) {
  return (
    <button
      className="group flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-md border border-white/10 bg-[#150d33] p-2.5 text-left transition-colors hover:border-brand-accent hover:bg-[#312852] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
      type="button"
      disabled={disabled}
      aria-label={`Entrar na sala de ${room.hostName}, código ${room.pin}${label ? `, ${label}` : ''}`}
      onClick={onJoin}
    >
      <span className="text-2xl leading-none" aria-hidden="true">{room.hostAvatar}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium text-[#f6f4ff]">{room.hostName}</span>
        <span className="block truncate text-[11px] text-[#aaa3c0]">
          {label ? `${label} · ` : ''}Sala {room.pin}{room.rounds ? ` · ${room.rounds} rodadas` : ''}
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-1 rounded border border-[#14e4f5]/60 bg-[#14e4f5]/10 px-2.5 py-1.5 font-game-pixel text-[10px] tracking-wider text-[#14e4f5] uppercase group-hover:bg-[#14e4f5]/20">
        Entrar <DoorOpen size={14} aria-hidden="true" />
      </span>
    </button>
  )
}

type RoomDirectoryProps = {
  game: RoomGame
  isHosting: boolean
  hostName: string
  hostAvatar: string
  pin: string
  rounds?: number
  /** false: só anuncia a sala do anfitrião, sem renderizar a lista (uso dentro do lobby). */
  showList?: boolean
  /** Bloqueia a entrada pelos cards (ex.: perfil sem nome). */
  disabled?: boolean
  onJoin: (pin: string) => void
}

export function RoomDirectory({ game, isHosting, hostName, hostAvatar, pin, rounds, showList = true, disabled = false, onJoin }: RoomDirectoryProps) {
  const [rooms, setRooms] = useState<RoomListing[]>([])
  const [ready, setReady] = useState(false)
  const directoryId = useRef(createClientId())

  useEffect(() => {
    const client = supabase
    if (!client) return
    const channel: RealtimeChannel = client.channel(`rooms:${game}`, { config: { presence: { key: directoryId.current } } })
    const syncRooms = () => {
      const presence = channel.presenceState<DirectoryPresence>()
      const activeRooms = Object.values(presence).flat().filter((entry) => entry.pin)
      setRooms(activeRooms.filter((entry, index, entries) => entries.findIndex((roomEntry) => roomEntry.pin === entry.pin) === index))
    }

    channel
      .on('presence', { event: 'sync' }, syncRooms)
      .on('presence', { event: 'join' }, syncRooms)
      .on('presence', { event: 'leave' }, syncRooms)
      .subscribe(async (status) => {
        if (status !== 'SUBSCRIBED') return
        if (isHosting && pin) {
          await channel.track({ pin, hostName, hostAvatar, rounds })
        }
        syncRooms()
        setReady(true)
      })

    return () => { void client.removeChannel(channel) }
  }, [game, hostAvatar, hostName, isHosting, pin, rounds])

  if (!showList || !supabase) return null

  const list = (
    <>
      {rooms.length === 0 ? (
        <p className="rounded-md border border-dashed border-white/15 px-3 py-4 text-center text-xs text-[#aaa3c0]">
          {ready ? 'Nenhuma sala aberta agora. Crie a primeira!' : 'Procurando salas…'}
        </p>
      ) : (
        <ul className="grid max-h-[13.5rem] gap-2 overflow-y-auto overscroll-contain pr-1">
          {rooms.map((listedRoom) => (
            <li key={listedRoom.pin}>
              <RoomRow room={listedRoom} disabled={disabled} onJoin={() => onJoin(listedRoom.pin)} />
            </li>
          ))}
        </ul>
      )}
    </>
  )

  return (
    <section className="w-full text-left" aria-label="Salas ativas">
      <div className="mb-2 flex items-center justify-between text-[12px] font-extrabold tracking-wider text-brand-accent uppercase">
        <span className="flex items-center gap-2">
          <Users size={16} aria-hidden="true" />
          Salas ativas
        </span>
        <span aria-live="polite" className="text-[11px] text-[#aaa3c0]">
          {ready ? rooms.length : '…'}
        </span>
      </div>
      {list}
    </section>
  )
}
