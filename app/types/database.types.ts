export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  ctf: {
    Tables: {
      challenges: {
        Row: {
          category: string
          created_at: string
          decay_solves: number
          files: NonNullable<Json>
          flag_hash: string
          id: string
          initial_points: number
          is_active: boolean
          is_case_insensitive: boolean
          min_points: number
          prerequisite_id: string | null
          prompt: string
          title: string
        }
        ComputedFields: never
        Insert: {
          category: string
          created_at?: string
          decay_solves?: number
          files?: NonNullable<Json>
          flag_hash: string
          id: string
          initial_points?: number
          is_active?: boolean
          is_case_insensitive?: boolean
          min_points?: number
          prerequisite_id?: string | null
          prompt: string
          title: string
        }
        Update: {
          category?: string
          created_at?: string
          decay_solves?: number
          files?: NonNullable<Json>
          flag_hash?: string
          id?: string
          initial_points?: number
          is_active?: boolean
          is_case_insensitive?: boolean
          min_points?: number
          prerequisite_id?: string | null
          prompt?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "challenges_prerequisite_id_fkey"
            columns: ["prerequisite_id"]
            isOneToOne: false
            referencedRelation: "challenge_points"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "challenges_prerequisite_id_fkey"
            columns: ["prerequisite_id"]
            isOneToOne: false
            referencedRelation: "challenges"
            referencedColumns: ["id"]
          },
        ]
      }
      solves: {
        Row: {
          account_id: number
          challenge_id: string
          id: number
          solved_at: string
        }
        ComputedFields: never
        Insert: {
          account_id: number
          challenge_id: string
          id?: number
          solved_at?: string
        }
        Update: {
          account_id?: number
          challenge_id?: string
          id?: number
          solved_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "solves_challenge_id_fkey"
            columns: ["challenge_id"]
            isOneToOne: false
            referencedRelation: "challenge_points"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "solves_challenge_id_fkey"
            columns: ["challenge_id"]
            isOneToOne: false
            referencedRelation: "challenges"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      challenge_points: {
        Row: {
          category: string | null
          current_points: number | null
          decay_solves: number | null
          files: Json | null
          id: string | null
          initial_points: number | null
          is_active: boolean | null
          min_points: number | null
          prerequisite_id: string | null
          prompt: string | null
          solve_count: number | null
          title: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "challenges_prerequisite_id_fkey"
            columns: ["prerequisite_id"]
            isOneToOne: false
            referencedRelation: "challenge_points"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "challenges_prerequisite_id_fkey"
            columns: ["prerequisite_id"]
            isOneToOne: false
            referencedRelation: "challenges"
            referencedColumns: ["id"]
          },
        ]
      }
      leaderboard: {
        Row: {
          account_id: string | null
          last_solve: string | null
          last_solve_at: string | null
          nickname: string | null
          rank: number | null
          score: number | null
          solved: number | null
          solves_count: number | null
          total_points: number | null
          username: string | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      [_ in never]: never
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  mahjong: {
    Tables: {
      achievements: {
        Row: {
          account_id: number
          achieved_on: string
          created_at: string
          icon_url: string | null
          id: number
          title: string
          tournament_id: string
        }
        ComputedFields: never
        Insert: {
          account_id: number
          achieved_on: string
          created_at?: string
          icon_url?: string | null
          id?: never
          title: string
          tournament_id: string
        }
        Update: {
          account_id?: number
          achieved_on?: string
          created_at?: string
          icon_url?: string | null
          id?: never
          title?: string
          tournament_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "achievements_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "participants"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "achievements_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
        ]
      }
      fwmp_configs: {
        Row: {
          month: number
          points_map: Json | null
          tournament_bind_id: string
          year: number
        }
        ComputedFields: never
        Insert: {
          month: number
          points_map?: Json | null
          tournament_bind_id: string
          year: number
        }
        Update: {
          month?: number
          points_map?: Json | null
          tournament_bind_id?: string
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "fwmp_configs_tournament_bind_id_fkey"
            columns: ["tournament_bind_id"]
            isOneToOne: true
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
        ]
      }
      matches: {
        Row: {
          east_id: number
          east_score: number
          end_time: string
          group_tag: string | null
          id: number
          north_id: number | null
          north_score: number | null
          south_id: number
          south_score: number
          start_time: string
          tag: number
          tournament_bind_id: string
          uuid: string
          west_id: number
          west_score: number
        }
        ComputedFields: never
        Insert: {
          east_id: number
          east_score: number
          end_time: string
          group_tag?: string | null
          id?: number
          north_id?: number | null
          north_score?: number | null
          south_id: number
          south_score: number
          start_time: string
          tag: number
          tournament_bind_id: string
          uuid: string
          west_id: number
          west_score: number
        }
        Update: {
          east_id?: number
          east_score?: number
          end_time?: string
          group_tag?: string | null
          id?: number
          north_id?: number | null
          north_score?: number | null
          south_id?: number
          south_score?: number
          start_time?: string
          tag?: number
          tournament_bind_id?: string
          uuid?: string
          west_id?: number
          west_score?: number
        }
        Relationships: [
          {
            foreignKeyName: "matches_east_id_fkey"
            columns: ["east_id"]
            isOneToOne: false
            referencedRelation: "participants"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "matches_north_id_fkey"
            columns: ["north_id"]
            isOneToOne: false
            referencedRelation: "participants"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "matches_south_id_fkey"
            columns: ["south_id"]
            isOneToOne: false
            referencedRelation: "participants"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "matches_tournament_bind_id_fkey"
            columns: ["tournament_bind_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_west_id_fkey"
            columns: ["west_id"]
            isOneToOne: false
            referencedRelation: "participants"
            referencedColumns: ["account_id"]
          },
        ]
      }
      paipu_rounds: {
        Row: {
          babei_status: Json | null
          ben: number
          chang: number
          delta_scores: NonNullable<Json>
          dora_indicators: Json | null
          draw_tenpai: Json | null
          fulo_status: NonNullable<Json>
          id: number
          ju: number
          paipu_id: string
          riichi_status: NonNullable<Json>
          ron_seat: number | null
          win_turn: number | null
          won_cards: Json | null
          won_seat: number | null
          won_type: string
          won_yaku: Json | null
        }
        ComputedFields: never
        Insert: {
          babei_status?: Json | null
          ben: number
          chang: number
          delta_scores: NonNullable<Json>
          dora_indicators?: Json | null
          draw_tenpai?: Json | null
          fulo_status: NonNullable<Json>
          id?: number
          ju: number
          paipu_id: string
          riichi_status: NonNullable<Json>
          ron_seat?: number | null
          win_turn?: number | null
          won_cards?: Json | null
          won_seat?: number | null
          won_type: string
          won_yaku?: Json | null
        }
        Update: {
          babei_status?: Json | null
          ben?: number
          chang?: number
          delta_scores?: NonNullable<Json>
          dora_indicators?: Json | null
          draw_tenpai?: Json | null
          fulo_status?: NonNullable<Json>
          id?: number
          ju?: number
          paipu_id?: string
          riichi_status?: NonNullable<Json>
          ron_seat?: number | null
          win_turn?: number | null
          won_cards?: Json | null
          won_seat?: number | null
          won_type?: string
          won_yaku?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "paipu_rounds_paipu_id_fkey"
            columns: ["paipu_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["uuid"]
          },
        ]
      }
      paipu_yaku_dict: {
        Row: {
          created_at: string
          fan: number | null
          id: number
          name_chs: string
          name_chs_t: string
          name_en: string
          name_jp: string
          name_kr: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          fan?: number | null
          id?: number
          name_chs: string
          name_chs_t: string
          name_en: string
          name_jp: string
          name_kr: string
        }
        Update: {
          created_at?: string
          fan?: number | null
          id?: number
          name_chs?: string
          name_chs_t?: string
          name_en?: string
          name_jp?: string
          name_kr?: string
        }
        Relationships: []
      }
      participants: {
        Row: {
          account_id: number
          discord_id: number | null
          id: number
          nickname: string
        }
        ComputedFields: never
        Insert: {
          account_id: number
          discord_id?: number | null
          id?: number
          nickname: string
        }
        Update: {
          account_id?: number
          discord_id?: number | null
          id?: number
          nickname?: string
        }
        Relationships: []
      }
      player_yearly_mr: {
        Row: {
          account_id: number
          created_at: string | null
          matches_played: number
          mr_points: number
          year: number
        }
        ComputedFields: never
        Insert: {
          account_id: number
          created_at?: string | null
          matches_played?: number
          mr_points?: number
          year: number
        }
        Update: {
          account_id?: number
          created_at?: string | null
          matches_played?: number
          mr_points?: number
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "player_yearly_mr_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "participants"
            referencedColumns: ["account_id"]
          },
        ]
      }
      posts: {
        Row: {
          content_url: string
          created_at: string
          id: string
          kind: string
          published_on: string
          title: string
          tournament_id: string | null
        }
        ComputedFields: never
        Insert: {
          content_url: string
          created_at?: string
          id?: string
          kind: string
          published_on: string
          title: string
          tournament_id?: string | null
        }
        Update: {
          content_url?: string
          created_at?: string
          id?: string
          kind?: string
          published_on?: string
          title?: string
          tournament_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "posts_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
        ]
      }
      recent_pairings: {
        Row: {
          channel_id: string
          created_at: string | null
          id: number
          triplets: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          channel_id: string
          created_at?: string | null
          id?: number
          triplets: NonNullable<Json>
        }
        Update: {
          channel_id?: string
          created_at?: string | null
          id?: number
          triplets?: NonNullable<Json>
        }
        Relationships: []
      }
      result_exclusions: {
        Row: {
          account_id: number
          created_at: string
          post_id: string | null
          tournament_id: string
        }
        ComputedFields: never
        Insert: {
          account_id: number
          created_at?: string
          post_id?: string | null
          tournament_id: string
        }
        Update: {
          account_id?: number
          created_at?: string
          post_id?: string | null
          tournament_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "result_exclusions_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "participants"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "result_exclusions_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "result_exclusions_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
        ]
      }
      rules: {
        Row: {
          basepts: number
          id: string
          oka: number
          returnpts: number
          uma1: number
          uma2: number
          uma3: number
          uma4: number | null
        }
        ComputedFields: never
        Insert: {
          basepts?: number
          id?: string
          oka?: number
          returnpts?: number
          uma1?: number
          uma2?: number
          uma3?: number
          uma4?: number | null
        }
        Update: {
          basepts?: number
          id?: string
          oka?: number
          returnpts?: number
          uma1?: number
          uma2?: number
          uma3?: number
          uma4?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "rules_id_fkey"
            columns: ["id"]
            isOneToOne: true
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
        ]
      }
      tournaments: {
        Row: {
          content_url: string | null
          created_at: string
          dnfThreshold: number | null
          format: string
          icon: string
          id: string
          organizer: string | null
          phase_configs: Json | null
          region: string | null
          tier: string | null
          title: string
          updates_at: string
        }
        ComputedFields: never
        Insert: {
          content_url?: string | null
          created_at?: string
          dnfThreshold?: number | null
          format?: string
          icon?: string
          id?: string
          organizer?: string | null
          phase_configs?: Json | null
          region?: string | null
          tier?: string | null
          title: string
          updates_at: string
        }
        Update: {
          content_url?: string | null
          created_at?: string
          dnfThreshold?: number | null
          format?: string
          icon?: string
          id?: string
          organizer?: string | null
          phase_configs?: Json | null
          region?: string | null
          tier?: string | null
          title?: string
          updates_at?: string
        }
        Relationships: []
      }
      tourney_players: {
        Row: {
          created_at: string
          id: string
          player_id: number
          role: Database["mahjong"]["Enums"]["relay_role"]
          team_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          player_id: number
          role: Database["mahjong"]["Enums"]["relay_role"]
          team_id: string
        }
        Update: {
          created_at?: string
          id?: string
          player_id?: number
          role?: Database["mahjong"]["Enums"]["relay_role"]
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tourney_players_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "participants"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "tourney_players_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "tourney_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      tourney_teams: {
        Row: {
          created_at: string
          id: string
          logo: string | null
          name: string
          notes: string | null
          tournament_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          logo?: string | null
          name: string
          notes?: string | null
          tournament_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          logo?: string | null
          name?: string
          notes?: string | null
          tournament_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tourney_teams_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      monthly_player_ranks: {
        Row: {
          account_id: number | null
          month: number | null
          month_rank: number | null
          played_rounds: number | null
          points: number | null
          raw_score: number | null
          tournament_bind_id: string | null
          year: number | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      get_player_meetup_frequency: {
        Args: { p_start_time?: string; p_tournament_id?: string }
        Returns: {
          meet_up_count: number
          player1: number
          player1_name: string
          player2: number
          player2_name: string
        }[]
      }
      get_player_recent_ranks: {
        Args: { matches_count?: number; p_player_id: number }
        Returns: number[]
      }
      get_seat_frequency: {
        Args: { p_start_time?: string; p_tournament_id?: string }
        Returns: {
          account_id: number
          east: number
          mahjong_username: string
          north: number
          south: number
          west: number
        }[]
      }
      get_tournament_match_stats: {
        Args: { p_phase?: string; t_id: string }
        Returns: {
          avatar: string
          avg_rank: number
          avg_rank_east: number
          avg_rank_north: number
          avg_rank_south: number
          avg_rank_west: number
          avg_score: number
          avoid_last_rate_pct: number
          busting_rate: number
          east_count: number
          highest_point: number
          lowest_point: number
          nickname: string
          north_count: number
          play_count: number
          player_id: number
          rank_1_count: number
          rank_2_count: number
          rank_3_count: number
          rank_4_count: number
          south_count: number
          top_rate_pct: number
          top2_rate_pct: number
          west_count: number
        }[]
      }
      get_tournament_playstyle_stats: {
        Args: { p_phase?: string; t_id: string }
        Returns: {
          avatar: string
          avg_baopai: number
          avg_deal_in_score: number
          avg_turns: number
          avg_win_score: number
          babei_rate_pct: number
          call_rate: number
          dama_rate: number
          deal_in_rate: number
          draw_tenpai_rate: number
          exhaustive_draw_rate: number
          li_baopai_rate_pct: number
          nickname: string
          player_id: number
          riichi_rate: number
          total_rounds: number
          tsumo_rate: number
          win_rate: number
        }[]
      }
      get_tournament_yakuman: {
        Args: { p_phase?: string; t_id: string }
        Returns: {
          avatar: string
          ben: number
          chang: number
          game_no: number
          han_total: number
          is_counted: boolean
          ju: number
          match_id: string
          nickname: string
          played_on: string
          player_id: number
          points: number
          won_type: string
          yaku_ids: number[]
          yaku_names: string[]
        }[]
      }
    }
    Enums: {
      relay_role:
        | "Senpo"
        | "Jiho"
        | "Chuken"
        | "Fukusho"
        | "Taisho"
        | "Substitute"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  plazmaburst: {
    Tables: {
      maps: {
        Row: {
          category: Database["plazmaburst"]["Enums"]["map_category"]
          id: string
          name: string
          pb2_map_id: string
          thumbnail_url: string
        }
        ComputedFields: never
        Insert: {
          category: Database["plazmaburst"]["Enums"]["map_category"]
          id?: string
          name: string
          pb2_map_id: string
          thumbnail_url: string
        }
        Update: {
          category?: Database["plazmaburst"]["Enums"]["map_category"]
          id?: string
          name?: string
          pb2_map_id?: string
          thumbnail_url?: string
        }
        Relationships: []
      }
      match_game_stats: {
        Row: {
          aces: number
          clutches: number
          deaths: number
          double_kills: number
          id: string
          kills: number
          match_game_id: string
          penta_kills: number
          player_id: string
          quad_kills: number
          team_id: string
          triple_kills: number
        }
        ComputedFields: never
        Insert: {
          aces?: number
          clutches?: number
          deaths?: number
          double_kills?: number
          id?: string
          kills?: number
          match_game_id: string
          penta_kills?: number
          player_id: string
          quad_kills?: number
          team_id: string
          triple_kills?: number
        }
        Update: {
          aces?: number
          clutches?: number
          deaths?: number
          double_kills?: number
          id?: string
          kills?: number
          match_game_id?: string
          penta_kills?: number
          player_id?: string
          quad_kills?: number
          team_id?: string
          triple_kills?: number
        }
        Relationships: [
          {
            foreignKeyName: "match_game_stats_match_game_id_fkey"
            columns: ["match_game_id"]
            isOneToOne: false
            referencedRelation: "match_games"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_game_stats_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_game_stats_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      match_games: {
        Row: {
          blue_team_score: number
          game_number: number
          id: string
          map_id: string
          match_id: string
          red_team_score: number
          round_history: number[] | null
          status: Database["plazmaburst"]["Enums"]["match_status"]
        }
        ComputedFields: never
        Insert: {
          blue_team_score: number
          game_number: number
          id?: string
          map_id: string
          match_id: string
          red_team_score: number
          round_history?: number[] | null
          status?: Database["plazmaburst"]["Enums"]["match_status"]
        }
        Update: {
          blue_team_score?: number
          game_number?: number
          id?: string
          map_id?: string
          match_id?: string
          red_team_score?: number
          round_history?: number[] | null
          status?: Database["plazmaburst"]["Enums"]["match_status"]
        }
        Relationships: [
          {
            foreignKeyName: "match_games_map_id_fkey"
            columns: ["map_id"]
            isOneToOne: false
            referencedRelation: "maps"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_games_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
        ]
      }
      matches: {
        Row: {
          blue_team_id: string
          blue_team_score: number | null
          bracket_position: string | null
          completed_at: string | null
          format: Database["plazmaburst"]["Enums"]["match_format"]
          id: string
          next_loser_match_id: string | null
          next_match_id: string | null
          phase_tag: string
          red_team_id: string
          red_team_score: number | null
          scheduled_at: string | null
          status: Database["plazmaburst"]["Enums"]["match_status"]
          tournament_id: string
        }
        ComputedFields: never
        Insert: {
          blue_team_id: string
          blue_team_score?: number | null
          bracket_position?: string | null
          completed_at?: string | null
          format?: Database["plazmaburst"]["Enums"]["match_format"]
          id?: string
          next_loser_match_id?: string | null
          next_match_id?: string | null
          phase_tag: string
          red_team_id: string
          red_team_score?: number | null
          scheduled_at?: string | null
          status?: Database["plazmaburst"]["Enums"]["match_status"]
          tournament_id: string
        }
        Update: {
          blue_team_id?: string
          blue_team_score?: number | null
          bracket_position?: string | null
          completed_at?: string | null
          format?: Database["plazmaburst"]["Enums"]["match_format"]
          id?: string
          next_loser_match_id?: string | null
          next_match_id?: string | null
          phase_tag?: string
          red_team_id?: string
          red_team_score?: number | null
          scheduled_at?: string | null
          status?: Database["plazmaburst"]["Enums"]["match_status"]
          tournament_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "matches_blue_team_id_fkey"
            columns: ["blue_team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_next_loser_match_id_fkey"
            columns: ["next_loser_match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_next_match_id_fkey"
            columns: ["next_match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_red_team_id_fkey"
            columns: ["red_team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
        ]
      }
      players: {
        Row: {
          created_at: string
          discord_id: number | null
          id: string
          nickname: string
          profile_img: string | null
          profile_url: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          discord_id?: number | null
          id?: string
          nickname: string
          profile_img?: string | null
          profile_url?: string | null
        }
        Update: {
          created_at?: string
          discord_id?: number | null
          id?: string
          nickname?: string
          profile_img?: string | null
          profile_url?: string | null
        }
        Relationships: []
      }
      team_members: {
        Row: {
          created_at: string
          id: number
          joined_at: string | null
          left_at: string | null
          player_id: string
          role: Database["plazmaburst"]["Enums"]["role"]
          status: Database["plazmaburst"]["Enums"]["status"] | null
          team_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: number
          joined_at?: string | null
          left_at?: string | null
          player_id: string
          role?: Database["plazmaburst"]["Enums"]["role"]
          status?: Database["plazmaburst"]["Enums"]["status"] | null
          team_id: string
        }
        Update: {
          created_at?: string
          id?: number
          joined_at?: string | null
          left_at?: string | null
          player_id?: string
          role?: Database["plazmaburst"]["Enums"]["role"]
          status?: Database["plazmaburst"]["Enums"]["status"] | null
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_members_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_members_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      teams: {
        Row: {
          colour: string
          created_at: string
          id: string
          logo: string | null
          name: string
          notes: string | null
          short_sign: string
          tournament_id: string
        }
        ComputedFields: never
        Insert: {
          colour: string
          created_at?: string
          id?: string
          logo?: string | null
          name: string
          notes?: string | null
          short_sign: string
          tournament_id: string
        }
        Update: {
          colour?: string
          created_at?: string
          id?: string
          logo?: string | null
          name?: string
          notes?: string | null
          short_sign?: string
          tournament_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tourney_teams_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
        ]
      }
      tournaments: {
        Row: {
          content_url: string | null
          created_at: string | null
          format: string
          icon: string
          id: string
          organizer: string | null
          phase_configs: Json | null
          region: string | null
          tier: string | null
          title: string
          updates_at: string
        }
        ComputedFields: never
        Insert: {
          content_url?: string | null
          created_at?: string | null
          format?: string
          icon?: string
          id?: string
          organizer?: string | null
          phase_configs?: Json | null
          region?: string | null
          tier?: string | null
          title: string
          updates_at: string
        }
        Update: {
          content_url?: string | null
          created_at?: string | null
          format?: string
          icon?: string
          id?: string
          organizer?: string | null
          phase_configs?: Json | null
          region?: string | null
          tier?: string | null
          title?: string
          updates_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      get_tournament_player_stats: {
        Args: { t_id: string }
        Returns: {
          avatar: string
          details: Json
          nickname: string
          player_id: string
          scores: Json
        }[]
      }
    }
    Enums: {
      map_category: "arena" | "rails" | "snipers" | "rockets" | "rays" | "snd"
      match_format: "BO1" | "BO3" | "BO5" | "BO7"
      match_status:
        | "Upcoming"
        | "Completed"
        | "Walkover_Red"
        | "Walkover_Blue"
        | "Draw"
        | "Cancelled"
      role: "manager" | "player" | "substitute"
      status: "active" | "inactive" | "retired" | "traded" | "released"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      card_awards: {
        Row: {
          awarded_at: string
          card_id: string
          discord_id: number
          finish: string
          id: number
          reason: string | null
        }
        Insert: {
          awarded_at?: string
          card_id: string
          discord_id: number
          finish: string
          id?: never
          reason?: string | null
        }
        Update: {
          awarded_at?: string
          card_id?: string
          discord_id?: number
          finish?: string
          id?: never
          reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "card_awards_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "card_awards_discord_id_fkey"
            columns: ["discord_id"]
            isOneToOne: false
            referencedRelation: "discord_users"
            referencedColumns: ["discord_id"]
          },
          {
            foreignKeyName: "card_awards_finish_fkey"
            columns: ["finish"]
            isOneToOne: false
            referencedRelation: "card_finishes"
            referencedColumns: ["id"]
          },
        ]
      }
      card_finishes: {
        Row: {
          id: string
          rank: number
        }
        Insert: {
          id: string
          rank: number
        }
        Update: {
          id?: string
          rank?: number
        }
        Relationships: []
      }
      cards: {
        Row: {
          created_at: string
          fixed_finish: string | null
          id: string
          image_path: string
          kind: string
          sort_order: number
          title: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          fixed_finish?: string | null
          id: string
          image_path: string
          kind: string
          sort_order?: number
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          fixed_finish?: string | null
          id?: string
          image_path?: string
          kind?: string
          sort_order?: number
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cards_fixed_finish_fkey"
            columns: ["fixed_finish"]
            isOneToOne: false
            referencedRelation: "card_finishes"
            referencedColumns: ["id"]
          },
        ]
      }
      creator_overrides: {
        Row: {
          provider: string
          provider_account_id: string
          setting: string
        }
        Insert: {
          provider: string
          provider_account_id: string
          setting: string
        }
        Update: {
          provider?: string
          provider_account_id?: string
          setting?: string
        }
        Relationships: []
      }
      creator_videos: {
        Row: {
          duration_seconds: number
          kind: string
          listed: boolean
          provider: string
          provider_account_id: string
          started_at: string
          thumbnail_url: string | null
          title: string
          video_id: string
        }
        Insert: {
          duration_seconds: number
          kind: string
          listed?: boolean
          provider: string
          provider_account_id: string
          started_at: string
          thumbnail_url?: string | null
          title: string
          video_id: string
        }
        Update: {
          duration_seconds?: number
          kind?: string
          listed?: boolean
          provider?: string
          provider_account_id?: string
          started_at?: string
          thumbnail_url?: string | null
          title?: string
          video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "creator_videos_account_fk"
            columns: ["provider", "provider_account_id"]
            isOneToOne: false
            referencedRelation: "member_linked_accounts"
            referencedColumns: ["provider", "provider_account_id"]
          },
        ]
      }
      discord_users: {
        Row: {
          avatar: string | null
          banner: string | null
          banner_checked_at: string | null
          created_at: string
          discord_id: number
          global_name: string | null
          guild_banner: string | null
          in_guild: boolean
          joined_at: string | null
          server_nick: string | null
          synced_at: string | null
          username: string
        }
        ComputedFields: never
        Insert: {
          avatar?: string | null
          banner?: string | null
          banner_checked_at?: string | null
          created_at?: never
          discord_id: number
          global_name?: string | null
          guild_banner?: string | null
          in_guild?: boolean
          joined_at?: string | null
          server_nick?: string | null
          synced_at?: string | null
          username: string
        }
        Update: {
          avatar?: string | null
          banner?: string | null
          banner_checked_at?: string | null
          created_at?: never
          discord_id?: number
          global_name?: string | null
          guild_banner?: string | null
          in_guild?: boolean
          joined_at?: string | null
          server_nick?: string | null
          synced_at?: string | null
          username?: string
        }
        Relationships: []
      }
      forest_coin_ledger: {
        Row: {
          created_at: string
          delta: number
          discord_id: number
          id: number
          reason: string
          ref: number
        }
        Insert: {
          created_at?: string
          delta: number
          discord_id: number
          id?: never
          reason: string
          ref: number
        }
        Update: {
          created_at?: string
          delta?: number
          discord_id?: number
          id?: never
          reason?: string
          ref?: number
        }
        Relationships: [
          {
            foreignKeyName: "forest_coin_ledger_discord_id_fkey"
            columns: ["discord_id"]
            isOneToOne: false
            referencedRelation: "member_profiles"
            referencedColumns: ["discord_id"]
          },
        ]
      }
      member_key_redemptions: {
        Row: {
          created_at: string
          discord_id: number
          game_name: string
          id: number
          redeemed_at: string | null
          sent_at: string
          steam_app_id: number | null
          steam_key: string
        }
        ComputedFields: never
        Insert: {
          created_at: string
          discord_id: number
          game_name: string
          id?: never
          redeemed_at?: string | null
          sent_at: string
          steam_app_id?: number | null
          steam_key: string
        }
        Update: {
          created_at?: string
          discord_id?: number
          game_name?: string
          id?: never
          redeemed_at?: string | null
          sent_at?: string
          steam_app_id?: number | null
          steam_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_key_redemptions_discord_id_fkey"
            columns: ["discord_id"]
            isOneToOne: false
            referencedRelation: "discord_users"
            referencedColumns: ["discord_id"]
          },
        ]
      }
      member_linked_accounts: {
        Row: {
          discord_id: number
          id: number
          is_active: boolean | null
          last_active_at: string | null
          last_checked_at: string | null
          linked_at: string
          name: string
          provider: string
          provider_account_id: string
          show_on_profile: boolean
          source: string
          verified: boolean
        }
        Insert: {
          discord_id: number
          id?: never
          is_active?: boolean | null
          last_active_at?: string | null
          last_checked_at?: string | null
          linked_at?: string
          name: string
          provider: string
          provider_account_id: string
          show_on_profile?: boolean
          source?: string
          verified?: boolean
        }
        Update: {
          discord_id?: number
          id?: never
          is_active?: boolean | null
          last_active_at?: string | null
          last_checked_at?: string | null
          linked_at?: string
          name?: string
          provider?: string
          provider_account_id?: string
          show_on_profile?: boolean
          source?: string
          verified?: boolean
        }
        Relationships: []
      }
      member_profiles: {
        Row: {
          bond_status: string | null
          created_at: string
          discord_id: number
          forest_coins: number
          historical_boost_months: number
          intro: string | null
          is_currently_boosting: boolean
          metadata: Json
          nitro_crystals: number
          premium_since: string | null
          updated_at: string
          xp: number
        }
        ComputedFields: never
        Insert: {
          bond_status?: string | null
          created_at?: string
          discord_id: number
          forest_coins?: number
          historical_boost_months?: number
          intro?: string | null
          is_currently_boosting?: boolean
          metadata?: Json
          nitro_crystals?: number
          premium_since?: string | null
          updated_at?: string
          xp?: number
        }
        Update: {
          bond_status?: string | null
          created_at?: string
          discord_id?: number
          forest_coins?: number
          historical_boost_months?: number
          intro?: string | null
          is_currently_boosting?: boolean
          metadata?: Json
          nitro_crystals?: number
          premium_since?: string | null
          updated_at?: string
          xp?: number
        }
        Relationships: [
          {
            foreignKeyName: "member_profiles_discord_id_fkey"
            columns: ["discord_id"]
            isOneToOne: true
            referencedRelation: "discord_users"
            referencedColumns: ["discord_id"]
          },
        ]
      }
      member_xp_awards: {
        Row: {
          amount: number
          awarded_at: string
          created_at: string
          discord_id: number
          id: number
          reason: string | null
          source: string
          source_ref: string
        }
        Insert: {
          amount: number
          awarded_at: string
          created_at?: string
          discord_id: number
          id?: never
          reason?: string | null
          source: string
          source_ref: string
        }
        Update: {
          amount?: number
          awarded_at?: string
          created_at?: string
          discord_id?: number
          id?: never
          reason?: string | null
          source?: string
          source_ref?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_xp_awards_discord_id_fkey"
            columns: ["discord_id"]
            isOneToOne: false
            referencedRelation: "discord_users"
            referencedColumns: ["discord_id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      claim_streamelements_points: {
        Args: { p_discord_id: number }
        Returns: {
          balance: number
          coins: number
          row_id: number
          status: string
        }[]
      }
      discord_avatar_url: {
        Args: { p_avatar: string; p_discord_id: number }
        Returns: string
      }
      member_cards: {
        Args: { p_discord_id: number }
        Returns: {
          copies: number
          finish: string
          id: string
          image_path: string
          kind: string
          sort_order: number
          title: string
          updated_at: string
        }[]
      }
      member_has_minecraft: {
        Args: { p_discord_id: number }
        Returns: boolean
      }
      member_minecraft: { Args: { p_discord_id: number }; Returns: Json }
      member_smp_unlocks: {
        Args: { p_discord_id: number; p_season: number; p_uuid: string }
        Returns: Json
      }
      member_xp_awards_after_change: { Args: never; Returns: undefined }
      recompute_member_xp: { Args: { p_discord_id: number }; Returns: undefined }
      smp_season_tree: { Args: { p_season: number }; Returns: Json }
      streamelements_claim_status: {
        Args: { p_discord_id: number }
        Returns: {
          balance: number
          coins: number
          row_id: number
          status: string
        }[]
      }
      sync_xp_awards: { Args: never; Returns: Json }
      uhc_tournament: { Args: { p_id: string }; Returns: Json }
      uhc_tournaments: { Args: never; Returns: Json }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  trpg: {
    Tables: {
      characters: {
        Row: {
          attributes: NonNullable<Json>
          avatar_url: string | null
          created_at: string
          discord_id: number
          hp: number
          id: string
          insanity: string | null
          is_active: boolean
          mp: number
          name: string
          san: number
          skills: NonNullable<Json>
          story: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attributes?: NonNullable<Json>
          avatar_url?: string | null
          created_at?: string
          discord_id: number
          hp?: number
          id?: string
          insanity?: string | null
          is_active?: boolean
          mp?: number
          name: string
          san?: number
          skills?: NonNullable<Json>
          story?: string | null
          updated_at?: string
        }
        Update: {
          attributes?: NonNullable<Json>
          avatar_url?: string | null
          created_at?: string
          discord_id?: number
          hp?: number
          id?: string
          insanity?: string | null
          is_active?: boolean
          mp?: number
          name?: string
          san?: number
          skills?: NonNullable<Json>
          story?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      curse_stats: {
        Row: {
          count: number
          total_messages: number
          updated_at: string | null
          user_id: string
          username: string | null
          year: number
        }
        ComputedFields: never
        Insert: {
          count?: number
          total_messages?: number
          updated_at?: string | null
          user_id: string
          username?: string | null
          year: number
        }
        Update: {
          count?: number
          total_messages?: number
          updated_at?: string | null
          user_id?: string
          username?: string | null
          year?: number
        }
        Relationships: []
      }
      liner_battles: {
        Row: {
          channel_id: string
          created_at: string | null
          id: number
          message_id: string | null
          p1_hp: number
          p1_id: string
          p1_name: string
          p1_seq: string | null
          p2_hp: number
          p2_id: string | null
          p2_name: string | null
          p2_seq: string | null
          round: number
          status: string
          system_seq: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          channel_id: string
          created_at?: string | null
          id?: number
          message_id?: string | null
          p1_hp?: number
          p1_id: string
          p1_name: string
          p1_seq?: string | null
          p2_hp?: number
          p2_id?: string | null
          p2_name?: string | null
          p2_seq?: string | null
          round?: number
          status?: string
          system_seq?: string | null
          updated_at?: string | null
        }
        Update: {
          channel_id?: string
          created_at?: string | null
          id?: number
          message_id?: string | null
          p1_hp?: number
          p1_id?: string
          p1_name?: string
          p1_seq?: string | null
          p2_hp?: number
          p2_id?: string | null
          p2_name?: string | null
          p2_seq?: string | null
          round?: number
          status?: string
          system_seq?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      quaso_transactions: {
        Row: {
          amount: number
          created_at: string | null
          give_date: string
          giver_id: string
          giver_name: string
          id: number
          receiver_id: string
          receiver_name: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          created_at?: string | null
          give_date?: string
          giver_id: string
          giver_name: string
          id?: number
          receiver_id: string
          receiver_name: string
        }
        Update: {
          amount?: number
          created_at?: string | null
          give_date?: string
          giver_id?: string
          giver_name?: string
          id?: number
          receiver_id?: string
          receiver_name?: string
        }
        Relationships: []
      }
      room_sessions: {
        Row: {
          created_at: string | null
          ended_at: string | null
          gm_ids: string[]
          gm_thread_id: string
          id: number
          main_thread_id: string
          player_ids: string[]
          room_name: string
          status: string
          summary: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          ended_at?: string | null
          gm_ids?: string[]
          gm_thread_id: string
          id?: number
          main_thread_id: string
          player_ids?: string[]
          room_name: string
          status?: string
          summary?: string | null
        }
        Update: {
          created_at?: string | null
          ended_at?: string | null
          gm_ids?: string[]
          gm_thread_id?: string
          id?: number
          main_thread_id?: string
          player_ids?: string[]
          room_name?: string
          status?: string
          summary?: string | null
        }
        Relationships: []
      }
      skill_test_attempts: {
        Row: {
          created_at: string
          discord_id: number
          id: string
          metrics: NonNullable<Json>
          module_id: number
          rating: string
          score: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          discord_id: number
          id?: string
          metrics?: NonNullable<Json>
          module_id: number
          rating?: string
          score: number
        }
        Update: {
          created_at?: string
          discord_id?: number
          id?: string
          metrics?: NonNullable<Json>
          module_id?: number
          rating?: string
          score?: number
        }
        Relationships: []
      }
      sync_cursors: {
        Row: {
          channel_id: string
          last_message_id: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          channel_id: string
          last_message_id: string
          updated_at?: string | null
        }
        Update: {
          channel_id?: string
          last_message_id?: string
          updated_at?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      v_skill_leaderboard: {
        Row: {
          avatar_url: string | null
          created_at: string | null
          discord_id: string | null
          global_rank: number | null
          metrics: Json | null
          module_id: number | null
          operator_name: string | null
          rating: string | null
          score: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_skill_personal_bests: {
        Row: {
          best_score: number | null
          discord_id: string | null
          last_achieved_at: string | null
          module_id: number | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      activate_character: {
        Args: { p_character_name: string; p_discord_id: number }
        Returns: undefined
      }
      apply_curse_sync: {
        Args: {
          p_channel_id: string
          p_deltas: Json
          p_expected_cursor: string
          p_new_cursor: string
        }
        Returns: boolean
      }
      get_quaso_leaderboard: {
        Args: { p_limit?: number; p_mode: string }
        Returns: {
          total: number
          user_id: string
          username: string
        }[]
      }
      give_quaso: {
        Args: {
          p_amount: number
          p_giver_id: string
          p_giver_name: string
          p_receiver_id: string
          p_receiver_name: string
        }
        Returns: Json
      }
      increment_curse_count: {
        Args: {
          p_curse_delta: number
          p_msg_delta: number
          p_user_id: string
          p_username: string
          p_year: number
        }
        Returns: undefined
      }
      record_room_player: {
        Args: { p_main_thread_id: string; p_player_id: string }
        Returns: undefined
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  ctf: {
    Enums: {},
  },
  mahjong: {
    Enums: {
      relay_role: [
        "Senpo",
        "Jiho",
        "Chuken",
        "Fukusho",
        "Taisho",
        "Substitute",
      ],
    },
  },
  plazmaburst: {
    Enums: {
      map_category: ["arena", "rails", "snipers", "rockets", "rays", "snd"],
      match_format: ["BO1", "BO3", "BO5", "BO7"],
      match_status: [
        "Upcoming",
        "Completed",
        "Walkover_Red",
        "Walkover_Blue",
        "Draw",
        "Cancelled",
      ],
      role: ["manager", "player", "substitute"],
      status: ["active", "inactive", "retired", "traded", "released"],
    },
  },
  public: {
    Enums: {},
  },
  trpg: {
    Enums: {},
  },
} as const
