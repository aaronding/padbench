<!--
  Help's article on the mini games (docs/plan.md, Help center, Getting started, and The
  fighting-game test, The shoot 'em up test, The first-person shooter test and The racing test):
  the four tests under Games in a pad's tools, each a part of its own, with how it plays and what
  it reads of the pad, and their settings where they have them.
-->
<script lang="ts">
  import { m } from '$lib/paraglide/messages.js';
  import Article from '../../Article.svelte';
  import SeeAlso from '../../SeeAlso.svelte';
  import { ARTICLES } from '../../tree';

  const { anchors } = ARTICLES.games;

  const commands = [
    m.help_games_fighting_qcf,
    m.help_games_fighting_dp,
    m.help_games_fighting_hcf,
    m.help_games_fighting_double,
    m.help_games_fighting_360,
    m.help_games_fighting_22,
    m.help_games_fighting_charge,
    m.help_games_fighting_dashes
  ];

  const shmup = [
    m.help_games_shmup_steering,
    m.help_games_shmup_diagonals,
    m.help_games_shmup_angles,
    m.help_games_shmup_dead_zone
  ];

  const shooter = [
    m.help_games_shooter_dead_zone,
    m.help_games_shooter_reach,
    m.help_games_shooter_step,
    m.help_games_shooter_points
  ];

  /** The racing test's readings, in the three groups the test shows them in. */
  const racing = [
    {
      intro: m.help_games_racing_turn,
      readings: [
        m.help_games_racing_rows,
        m.help_games_racing_drift,
        m.help_games_racing_noise,
        m.help_games_racing_angle_step,
        m.help_games_racing_steady
      ]
    },
    {
      intro: m.help_games_racing_stick,
      readings: [m.help_games_racing_dead_zone, m.help_games_racing_reach]
    },
    {
      intro: m.help_games_racing_pedals,
      readings: [
        m.help_games_racing_range,
        m.help_games_racing_levels,
        m.help_games_racing_press,
        m.help_games_racing_release,
        m.help_games_racing_wander
      ]
    }
  ];
</script>

<Article id="games">
  <p class="lead">{m.help_games_lead()}</p>

  <h2 id="fighting">{anchors.fighting()}</h2>
  <p>{m.help_games_fighting_1()}</p>
  <p>{m.help_games_fighting_2()}</p>
  <h3>{m.help_games_fighting_numpad()}</h3>
  <p>{m.help_games_fighting_numpad_1()}</p>
  <p>{m.help_games_fighting_numpad_2()}</p>
  <h3>{m.help_games_fighting_list()}</h3>
  <p>{m.help_games_fighting_list_1()}</p>
  <ul>
    {#each commands as command, i (i)}
      <li>{command()}</li>
    {/each}
  </ul>
  <h3>{m.help_games_fighting_frames()}</h3>
  <p>{m.help_games_fighting_frames_1()}</p>
  <p>{m.help_games_fighting_frames_2()}</p>
  <h3>{m.help_games_fighting_buttons()}</h3>
  <p>{m.help_games_fighting_buttons_1()}</p>
  <p>{m.help_games_fighting_buttons_2()}</p>
  <h3>{m.help_games_fighting_dummy()}</h3>
  <p>{m.help_games_fighting_dummy_1()}</p>
  <h3>{m.help_games_fighting_history()}</h3>
  <p>{m.help_games_fighting_history_1()}</p>
  <p>{m.help_games_fighting_history_2()}</p>

  <h2 id="shmup">{anchors.shmup()}</h2>
  <p>{m.help_games_shmup_1()}</p>
  <p>{m.help_games_shmup_2()}</p>
  <p>{m.help_games_shmup_3()}</p>
  <h3>{m.help_games_shmup_readings()}</h3>
  <ul>
    {#each shmup as reading, i (i)}
      <li>{reading()}</li>
    {/each}
  </ul>
  <p>{m.help_games_shmup_readings_1()}</p>
  <SeeAlso topic="sticks#dead-zone" />

  <h2 id="shooter">{anchors.shooter()}</h2>
  <p>{m.help_games_shooter_1()}</p>
  <p>{m.help_games_shooter_2()}</p>
  <p>{m.help_games_shooter_3()}</p>
  <h3>{m.help_games_shooter_readings()}</h3>
  <ul>
    {#each shooter as reading, i (i)}
      <li>{reading()}</li>
    {/each}
  </ul>
  <p>{m.help_games_shooter_readings_1()}</p>
  <SeeAlso topic="triggers" />
  <h3>{m.help_games_shooter_settings()}</h3>
  <p>{m.help_games_shooter_settings_1()}</p>
  <p>{m.help_games_shooter_settings_2()}</p>

  <h2 id="racing">{anchors.racing()}</h2>
  <p>{m.help_games_racing_1()}</p>
  <p>{m.help_games_racing_2()}</p>
  <h3>{m.help_games_racing_steering()}</h3>
  <p>{m.help_games_racing_steering_1()}</p>
  <SeeAlso topic="motion#sensors" />
  <h3>{m.help_games_racing_settings()}</h3>
  <p>{m.help_games_racing_settings_1()}</p>
  <h3>{m.help_games_racing_readings()}</h3>
  {#each racing as { intro, readings }, i (i)}
    <p>{intro()}</p>
    <ul>
      {#each readings as reading, j (j)}
        <li>{reading()}</li>
      {/each}
    </ul>
  {/each}
  <p>{m.help_games_racing_readings_1()}</p>
  <h3>{m.help_games_racing_feedback()}</h3>
  <p>{m.help_games_racing_feedback_1()}</p>
  <SeeAlso topic="trigger-test#effects" />
</Article>
